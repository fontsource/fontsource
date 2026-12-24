import { appendFile, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { json } from '@fontsource-utils/packager';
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

import { loadBaseline } from './baseline.ts';
import { npmPackage } from './publish.ts';
import {
	type Candidate,
	jobRelease,
	type Seals,
	verifyRelease,
} from './tarball.ts';

type Baseline = Awaited<ReturnType<typeof loadBaseline>>;
interface Release extends Seals {
	release: string;
}
const kinds = ['static', 'variable'] as const;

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

async function checkPublication(entry: Candidate, sealed: string) {
	const { name, id, kind, version } = entry;
	const pkg = await npmPackage(name, 'latest');
	if (pkg?.version !== version || pkg.dist?.integrity !== entry.integrity) {
		throw new Error('Sealed release is not the verified latest package');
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

// Recover only from the sealed archives, never the editable review checkout.
async function readReceipt(base: Baseline, seals: Release, sealed: string) {
	const release = await verifyRelease(seals.release, seals, sealed);
	if (release.baseline !== base.fingerprint) {
		throw new Error('Expected a release for the current font-files baseline');
	}
	const receipt = z
		.strictObject({
			releaseDigest: Sha256Schema,
			verified: z.array(z.string()).min(1),
			failed: z.array(z.object({ name: z.string(), message: z.string() })),
		})
		.parse(await readJson(join(seals.release, 'publication.json')));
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
	return {
		entries: release.changed.filter((entry) => verified.has(entry.name)),
		total: release.changed.length,
	};
}

async function confirmTree(
	repository: string,
	base: Baseline,
	release: Release,
	out: string,
) {
	const sealed = join(out, 'sealed');
	const { entries, total } = await readReceipt(base, release, sealed);
	const { published } = base;
	const updates = new Map<string, FamilyDates>();
	const verified: Candidate[] = [];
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
		verified.push(entry);
	});
	if (!verified.length) {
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
	console.log(`Verified ${verified.length}/${total} package replacements`);
	return { verified, partial: verified.length !== total };
}

export async function packageTree(
	repository: string,
	out: string,
	release: Release,
) {
	const base = await loadBaseline(repository);
	const result = await stage(out, (temporary) =>
		confirmTree(repository, base, release, temporary),
	);
	return { ...result, replaced: base.replacedPaths(result.verified) };
}

if (import.meta.main) {
	const { RUNNER_TEMP, GITHUB_OUTPUT } = process.env;
	if (!RUNNER_TEMP || !GITHUB_OUTPUT) {
		throw new Error('Missing confirmation job context');
	}
	const { replaced, verified, partial } = await packageTree(
		process.cwd(),
		join(RUNNER_TEMP, 'confirmed'),
		jobRelease(),
	);
	const targets = verified.flatMap(({ destination, kind, id }) => [
		destination,
		`metadata/artifacts/${kind}/${id}.json`,
	]);
	await writeFile(join(RUNNER_TEMP, 'targets'), `${targets.join('\n')}\n`);
	await writeFile(join(RUNNER_TEMP, 'replaced'), replaced);
	await appendFile(GITHUB_OUTPUT, `partial=${partial}\n`);
}
