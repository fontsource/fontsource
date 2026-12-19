import { copyFile, cp, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';

import { json, packageName } from '@fontsource-utils/packager';
import { localIds, reviewPackage } from '@fontsource-utils/packager/replay';
import {
	forEachConcurrent,
	readJson,
	stage,
} from '@fontsource-utils/packager/storage';
import { compareStrings } from '@fontsource-utils/registry/content';
import { readPublishedOutput } from '@fontsource-utils/registry/published';
import { PublishedPackagesSchema } from '@fontsource-utils/registry/published-packages';
import { IdSchema, Sha256Schema } from '@fontsource-utils/registry/views';
import { z } from 'zod';

import { checkProviderPath, loadBaseline } from './baseline.ts';
import { type Approval, type Candidate, verifyRelease } from './tarball.ts';

type Baseline = Awaited<ReturnType<typeof loadBaseline>>;
interface Release extends Approval {
	release: string;
}
const kinds = ['static', 'variable'] as const;

// Only a reviewed replacement tree goes into Git. The binaries stay in the sealed archives.
async function copyText(
	source: string,
	destination: string,
	inventory: string,
	target: string,
) {
	await mkdir(dirname(target), { recursive: true });
	await copyFile(inventory, target);
	await cp(source, destination, {
		recursive: true,
		force: false,
		errorOnExist: true,
		filter: (path) => path !== join(source, 'files'),
	});
}

async function writeList(out: string, dates: Record<string, string>) {
	const sorted = Object.entries(dates).sort(([a], [b]) => compareStrings(a, b));
	if (!sorted.length) {
		throw new Error('Empty catalog');
	}
	await writeFile(
		join(out, 'FONTLIST.json'),
		JSON.stringify(Object.fromEntries(sorted), null, 2),
	);
}

async function reviewTree(base: Baseline, from: string, out: string) {
	const dates: Record<string, string> = {};
	for (const root of base.roots) {
		await mkdir(join(out, root), { recursive: true });
	}
	for (const id of await localIds(from)) {
		for (const kind of kinds) {
			if (base.exclude.has(packageName(id, kind === 'variable'))) {
				continue;
			}
			const pkg = await reviewPackage(from, id, kind);
			if (!pkg) {
				continue;
			}
			const destination = base.destination(id, kind, pkg.metadata.provider);
			await copyText(
				join(from, kind, id),
				join(out, destination),
				join(from, 'inventory', kind, `${id}.json`),
				join(out, 'metadata/artifacts', kind, `${id}.json`),
			);
			dates[id] = pkg.sourceModified;
		}
	}
	await writeList(out, dates);
}

async function exportTree(base: Baseline, from: string, out: string) {
	// Proposals have no index. In a mixed checkout select only verified v6 versions.
	const confirmed = Object.keys(base.published).length > 0;
	if (confirmed) {
		for (const [id, versions] of Object.entries(base.published)) {
			for (const kind of kinds) {
				const version = versions[kind];
				if (!version || Number.parseInt(version, 10) < 6) {
					continue;
				}
				const pkg = base.stampedPackage(id, kind);
				if (!pkg) {
					throw new Error(
						`Unconfirmed descriptor: ${packageName(id, kind === 'variable')}`,
					);
				}
				await copyText(
					join(from, pkg.path),
					join(out, kind, id),
					join(from, 'metadata/artifacts', kind, `${id}.json`),
					join(out, 'inventory', kind, `${id}.json`),
				);
			}
		}
	} else {
		await cp(join(from, 'metadata/artifacts'), join(out, 'inventory'), {
			recursive: true,
		});
		for (const [name, pkg] of base.packages) {
			const [scope, id] = name.split('/');
			const kind = scope === '@fontsource' ? 'static' : 'variable';
			await cp(join(from, pkg.path), join(out, kind, id), { recursive: true });
		}
	}
	for (const id of await localIds(out)) {
		for (const kind of kinds) {
			const pkg = await reviewPackage(out, id, kind);
			const original = base.packages.get(packageName(id, kind === 'variable'));
			if (pkg && original) {
				checkProviderPath(original.path, id, kind, pkg.metadata.provider);
			}
		}
	}
}

async function checkPublication(entry: Candidate, sealed: string) {
	const { name, id, kind, version } = entry;
	const response = await fetch(`https://registry.npmjs.org/${name}/latest`, {
		signal: AbortSignal.timeout(30_000),
	});
	if (!response.ok) {
		throw new Error(`npm returned ${response.status}`);
	}
	const pkg = await response.json();
	if (
		pkg.name !== name ||
		pkg.version !== version ||
		pkg.dist?.integrity !== entry.integrity
	) {
		throw new Error('Approved release is not the verified latest package');
	}
	const output = await readPublishedOutput(id, kind, version);
	const { metadata, manifest } = z
		.object({ metadata: z.unknown(), manifest: z.unknown() })
		.parse(await readJson(join(sealed, 'inventory', kind, `${id}.json`)));
	if (
		!isDeepStrictEqual(output.manifest, manifest) ||
		!isDeepStrictEqual(output.metadata, metadata)
	) {
		throw new Error('API output differs from the sealed package');
	}
	return output;
}

type FamilyDates = Partial<Record<Candidate['kind'], string>>;

// Retain unselected families. A surviving sibling may be newer than its replacement.
async function updateList(
	repository: string,
	base: Baseline,
	out: string,
	updates: Map<string, FamilyDates>,
) {
	const dates = z
		.record(IdSchema, z.iso.date())
		.parse(await readJson(join(repository, 'FONTLIST.json')));
	let legacy: Record<string, { lastModified: string }> | undefined;
	for (const [id, changes] of updates) {
		for (const kind of kinds) {
			const version = base.published[id][kind];
			if (!version || changes[kind]) {
				continue;
			}
			if (Number.parseInt(version, 10) < 6) {
				legacy ??= z
					.record(IdSchema, z.object({ lastModified: z.iso.date() }))
					.parse(await readJson(join(repository, 'metadata/fontsource.json')));
				changes[kind] = legacy[id].lastModified;
				continue;
			}
			const sibling = base.stampedPackage(id, kind);
			if (!sibling) {
				throw new Error(`Unconfirmed sibling ${id}/${kind}`);
			}
			const inventory = await readJson(
				join(repository, 'metadata/artifacts', kind, `${id}.json`),
			);
			changes[kind] = z
				.object({ manifest: z.object({ sourceModified: z.iso.date() }) })
				.parse(inventory).manifest.sourceModified;
		}
		dates[id] = Object.values(changes).sort((a, b) => compareStrings(b, a))[0];
	}
	await writeList(out, dates);
}

// Recover only from the approved archives, never the editable review checkout.
async function recoverApprovedEntries(
	base: Baseline,
	approval: Release,
	sealed: string,
) {
	const release = await verifyRelease(approval.release, approval, sealed);
	if (
		release.schemaVersion !== 2 ||
		release.channel !== 'stable' ||
		release.baseline !== base.fingerprint
	) {
		throw new Error(
			'Expected a stable release for the current font-files baseline',
		);
	}
	const receipt = z
		.strictObject({
			releaseDigest: Sha256Schema,
			verified: z.array(z.string()).min(1),
			failed: z.array(z.object({ name: z.string(), message: z.string() })),
		})
		.parse(await readJson(join(approval.release, 'publication.json')));
	if (receipt.releaseDigest !== release.releaseDigest) {
		throw new Error('Wrong publication receipt');
	}
	const names = [
		...receipt.verified,
		...receipt.failed.map((row) => row.name),
	].sort();
	if (
		!isDeepStrictEqual(names, release.changed.map((row) => row.name).sort()) ||
		names.some((name) => base.exclude.has(name))
	) {
		throw new Error('Invalid publication receipt');
	}
	const verified = new Set(receipt.verified);
	return release.changed.filter((entry) => verified.has(entry.name));
}

async function confirmTree(
	repository: string,
	base: Baseline,
	release: Release,
	out: string,
) {
	const sealed = join(out, 'sealed');
	const entries = await recoverApprovedEntries(base, release, sealed);
	const { published } = base;
	const updates = new Map<string, FamilyDates>();
	let verified = 0;
	await forEachConcurrent(entries, async (entry) => {
		const { id, kind, name, version, destination } = entry;
		const output = await checkPublication(entry, sealed).catch((error) => {
			console.warn(`Retained previous publication: ${name}: ${error}`);
		});
		if (!output) {
			return;
		}
		if (destination !== base.destination(id, kind, output.metadata.provider)) {
			throw new Error(`Unexpected destination for ${name}`);
		}
		const target = join(out, destination);
		const inventory = join(out, 'metadata/artifacts', kind);
		await mkdir(dirname(target), { recursive: true });
		await mkdir(inventory, { recursive: true });
		await rename(join(sealed, kind, id), target);
		await rename(
			join(sealed, 'inventory', kind, `${id}.json`),
			join(inventory, `${id}.json`),
		);
		published[id] = { ...published[id], [kind]: version };
		updates.set(id, {
			...updates.get(id),
			[kind]: output.manifest.sourceModified,
		});
		verified++;
	});
	if (!verified) {
		throw new Error('No confirmed packages to stage');
	}
	await rm(sealed, { recursive: true });
	await updateList(repository, base, out, updates);
	const sorted = Object.entries(published).sort(([a], [b]) =>
		a.localeCompare(b),
	);
	await writeFile(
		join(out, 'metadata/published.json'),
		json(PublishedPackagesSchema.parse(Object.fromEntries(sorted))),
	);
	console.log(`Verified ${verified}/${entries.length} package replacements`);
}

export async function packageTree(
	repository: string,
	out: string,
	action: Release | { from: string } | { export: true; from?: string },
) {
	const exporting = 'export' in action;
	const configRoot = resolve(repository);
	const input = exporting && action.from ? resolve(action.from) : configRoot;
	const base = await loadBaseline(input, {
		configRoot,
		// Proposals only need the destination layout and exclusions, never publication history.
		index:
			'release' in action || (exporting && input === configRoot)
				? 'required'
				: 'ignore',
	});
	await stage(out, async (temporary) => {
		if (exporting) {
			await exportTree(base, input, temporary);
		} else if ('release' in action) {
			await confirmTree(input, base, action, temporary);
		} else {
			await reviewTree(base, resolve(action.from), temporary);
		}
	});
}

if (import.meta.main) {
	const { values } = parseArgs({
		options: {
			'font-files': { type: 'string' },
			out: { type: 'string' },
			from: { type: 'string' },
			export: { type: 'boolean' },
			release: { type: 'string' },
			'approve-release': { type: 'string' },
			'approve-selection': { type: 'string' },
		},
	});
	const {
		'font-files': repository,
		out,
		from,
		release,
		'approve-release': approveRelease,
		'approve-selection': approveSelection,
	} = values;
	if (!repository || !out) {
		throw new Error('Specify --font-files and --out');
	}
	if (release || approveRelease || approveSelection) {
		if (
			!release ||
			!approveRelease ||
			!approveSelection ||
			values.export ||
			from
		) {
			throw new Error(
				'Specify only --release, --approve-release and --approve-selection',
			);
		}
		await packageTree(repository, out, {
			release,
			approveRelease,
			approveSelection,
		});
	} else if (values.export) {
		await packageTree(repository, out, { export: true, from });
	} else if (from) {
		await packageTree(repository, out, { from });
	} else {
		throw new Error('Specify --from, --export or --release');
	}
}
