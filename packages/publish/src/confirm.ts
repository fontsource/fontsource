import { appendFile, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { compareStrings } from '@fontsource-utils/formats/content';
import {
	hasPackageManifest,
	PublicationIndexSchema,
} from '@fontsource-utils/formats/published-packages';
import { IdSchema, Sha256Schema } from '@fontsource-utils/formats/views';
import { json } from '@fontsource-utils/packager';
import { readJson, stage } from '@fontsource-utils/packager/storage';
import { forEachConcurrent } from '@fontsource-utils/registry/concurrency';
import { readPublishedOutput } from '@fontsource-utils/registry/published';
import { safeErrorType } from '@fontsource-utils/telemetry';
import { logger } from '@fontsource-utils/telemetry/logger';
import { z } from 'zod';

import { loadBaseline, packagePaths } from './baseline.ts';
import { needsDeprecation, npmPackage } from './npm.ts';
import { stagePackages } from './stage.ts';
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
	if (pkg?.version !== version) {
		return 'npm-version';
	}
	if (pkg.dist?.integrity !== entry.integrity) {
		return 'npm-integrity';
	}
	const output = await readPublishedOutput(id, kind, version);
	const { metadata, manifest } = z
		.object({ metadata: z.unknown(), manifest: z.unknown() })
		.parse(
			await readJson(join(sealed, 'metadata/artifacts', kind, `${id}.json`)),
		);
	if (
		!isDeepStrictEqual(output.manifest, manifest) ||
		!isDeepStrictEqual(output.metadata, metadata)
	) {
		return 'api-output';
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
			if (!hasPackageManifest(version)) {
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

// Recover only from the sealed archives, never the generated files in Git.
async function readReceipt(base: Baseline, seals: Release, sealed: string) {
	const release = await verifyRelease(seals.release, seals, sealed);
	if (release.baseline !== base.fingerprint) {
		throw new Error('Expected a release for the current font-files baseline');
	}
	const receipt = z
		.strictObject({
			releaseDigest: Sha256Schema,
			verified: z.array(z.string()),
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
		!isDeepStrictEqual(
			names,
			[...release.changed, ...(release.deprecations ?? [])]
				.map((row) => row.name)
				.sort(),
		) ||
		names.some((name) => base.exclude.has(name))
	) {
		throw new Error('Invalid publication receipt');
	}
	if (!receipt.verified.length) {
		throw new Error(
			`No packages verified on npm (${receipt.failed.length} unconfirmed). Check publication.json before retrying.`,
		);
	}
	const verified = new Set(receipt.verified);
	let warningsConfirmed = true;
	for (const warning of release.deprecations ?? []) {
		if (
			!verified.has(warning.name) ||
			(await needsDeprecation(warning).catch(() => true))
		) {
			logger.warn('Unconfirmed npm deprecation', {
				operation: 'release.confirm',
				packageName: warning.name,
			});
			warningsConfirmed = false;
		}
	}
	return {
		entries: release.changed.filter((entry) => verified.has(entry.name)),
		total: release.changed.length,
		warningsConfirmed,
	};
}

async function confirmTree(
	repository: string,
	base: Baseline,
	release: Release,
	out: string,
) {
	const sealed = join(out, 'sealed');
	const { entries, total, warningsConfirmed } = await readReceipt(
		base,
		release,
		sealed,
	);
	const { published } = base;
	const updates = new Map<string, FamilyDates>();
	const verified: Candidate[] = [];
	await forEachConcurrent(entries, async (entry) => {
		const { id, kind, name, version, destination } = entry;
		const output = await checkPublication(entry, sealed).catch(safeErrorType);
		if (typeof output === 'string') {
			logger.warn('Retained previous publication', {
				operation: 'release.confirm',
				packageName: name,
				version,
				reason: output,
			});
			return;
		}
		if (destination !== base.destination(id, kind, output.metadata.provider)) {
			throw new Error(`Unexpected destination for ${name}`);
		}
		for (const path of packagePaths(entry)) {
			await mkdir(dirname(join(out, path)), { recursive: true });
			await rename(join(sealed, path), join(out, path));
		}
		published[id] = { ...published[id], [kind]: version };
		updates.set(id, {
			...updates.get(id),
			[kind]: output.manifest.sourceModified,
		});
		verified.push(entry);
	});
	if (!total) {
		// Warning-only releases never rewrite the package ledger or FONTLIST.
		return { verified, partial: !warningsConfirmed };
	}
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
		json(PublicationIndexSchema.parse(Object.fromEntries(sorted))),
	);
	const partial = verified.length !== total || !warningsConfirmed;
	logger[partial ? 'warn' : 'info']('Package replacement summary', {
		operation: 'release.confirm',
		verified: verified.length,
		total,
	});
	return { verified, partial };
}

export async function packageTree(
	repository: string,
	out: string,
	release: Release,
) {
	const base = await loadBaseline(repository);
	const { verified, partial } = await stage(out, (temporary) =>
		confirmTree(repository, base, release, temporary),
	);
	return {
		partial,
		replaced: base.replacedPaths(verified),
		targets: verified.flatMap(packagePaths),
	};
}

export async function recordConfirmed(job: 'publish' | 'confirm') {
	const { RUNNER_TEMP, GITHUB_OUTPUT } = process.env;
	if (!RUNNER_TEMP || !GITHUB_OUTPUT) {
		throw new Error('Missing confirmation job context');
	}
	const repository = process.cwd();
	const generated = join(RUNNER_TEMP, 'confirmed');
	const changes = await packageTree(repository, generated, jobRelease(job));
	await appendFile(GITHUB_OUTPUT, `partial=${changes.partial}\n`);
	return { repository, generated, ...changes };
}

if (import.meta.main) {
	const { repository, generated, replaced, targets } =
		await recordConfirmed('confirm');
	if (targets.length) {
		await stagePackages(repository, generated, replaced, [
			...targets,
			'FONTLIST.json',
			'metadata/published.json',
		]);
	}
}
