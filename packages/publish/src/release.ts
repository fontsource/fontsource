import { appendFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { compareStrings, sha256 } from '@fontsource-utils/formats/content';
import { packageKinds } from '@fontsource-utils/formats/package-kinds';
import { packageName } from '@fontsource-utils/formats/package-name';
import { RevisionSchema } from '@fontsource-utils/formats/registry';
import { json, writeAssets } from '@fontsource-utils/packager';
import { preparedPackageHash } from '@fontsource-utils/packager/identity';
import { stage } from '@fontsource-utils/packager/storage';
import {
	checkReleaseInputs,
	checkSnapshotInputs,
	revisionStatus,
} from '@fontsource-utils/pipeline/freshness';
import { loadArtifactCatalog } from '@fontsource-utils/registry/catalog';
import { forEachConcurrent } from '@fontsource-utils/registry/concurrency';
import { repositoryRoot } from '@fontsource-utils/registry/data';
import { logger } from '@fontsource-utils/telemetry/logger';
import { compareVersions } from 'compare-versions';

import { loadBaseline } from './baseline.ts';
import { planDeprecations } from './deprecations.ts';
import { needsDeprecation, npmPackage } from './npm.ts';
import { releaseRegistry, writeCandidate } from './prepared-packages.ts';
import {
	type PendingPackage,
	pack,
	type Release,
	selectionDigest,
	verifyRelease,
} from './tarball.ts';

function incrementLast(version: string) {
	const last = version.lastIndexOf('.') + 1;
	return version.slice(0, last) + String(Number(version.slice(last)) + 1);
}

async function availableVersion(name: string, initial: string, hash: string) {
	for (let version = initial; ; version = incrementLast(version)) {
		const published = await npmPackage(name, version);
		if (!published) {
			return { version };
		}
		// An earlier run may have published without updating font-files.
		if (published.publishHash === hash) {
			if (!published.dist) {
				throw new Error(`Missing archive integrity for ${name}@${version}`);
			}
			// Two unrecorded uploads can leave matching bytes behind a newer tag.
			// Continue looking rather than trying to confirm a superseded version.
			const latest = await npmPackage(name, 'latest');
			if (!latest || compareVersions(latest.version, version) <= 0) {
				return { version, integrity: published.dist.integrity };
			}
		}
	}
}

// Local dry runs always prepare a complete release.
export async function prepareRelease(fontFiles: string, out: string) {
	const release = await preparePhase(fontFiles, out);
	if (!release) {
		throw new Error('Empty release');
	}
	return release;
}

export async function preparePhase(
	fontFiles: string,
	out: string,
	dispatch?: {
		catalog: Awaited<ReturnType<typeof loadArtifactCatalog>>;
		phase?: 'warnings' | 'packages';
	},
) {
	const base = await loadBaseline(fontFiles);
	const { catalog, phase } = dispatch ?? {};
	const {
		revision,
		ids: allIds,
		retired,
	} = catalog ?? (await loadArtifactCatalog());
	// Seal warnings before the slow work of building unrelated font packages.
	const ids =
		phase === 'warnings'
			? []
			: allIds.filter((id) => !Object.hasOwn(retired, id)).sort();
	const warnings =
		phase === 'packages' ? [] : planDeprecations(retired, base.published);
	const deprecations: NonNullable<Release['deprecations']> = [];
	for (const warning of warnings) {
		if (!base.exclude.has(warning.name) && (await needsDeprecation(warning))) {
			deprecations.push(warning);
		}
	}
	if (!ids.length && !deprecations.length) {
		return;
	}
	const result = await stage(out, async (root) => {
		const scopes: Release['scopes'] = [];
		const frozen = await releaseRegistry(revision);
		const built = join(root, 'packages');
		async function prepareFamily(id: string, pending: PendingPackage[]) {
			for (const output of await frozen.resolve(id)) {
				const { kind, artifact, metadata: family } = output;
				const name = packageName(id, kind);
				const excluded = base.exclude.has(name);
				// Compare all current output with the confirmed artifact reference.
				// A rebuild alone must not cause a new version.
				const published = excluded
					? undefined
					: await base.publishedArtifact(id, kind);
				if (
					published &&
					preparedPackageHash(output, published.artifact) === published.hash
				) {
					scopes.push({
						id,
						kind,
						artifact: published.artifact,
						hash: published.hash,
						status: 'unchanged',
					});
					continue;
				}

				const hash = preparedPackageHash(output);
				const scope = { id, kind, artifact, hash };
				if (excluded) {
					scopes.push({ ...scope, status: 'excluded' });
					continue;
				}
				const destination = base.destination(id, kind, family.provider);
				const next = published ? incrementLast(published.version) : '6.0.0';
				const { version, integrity: occupied } = await availableVersion(
					name,
					next,
					hash,
				);
				const entry = {
					...scope,
					status: 'ready' as const,
					destination,
					version,
				};
				const view = await writeCandidate(built, output, version, hash);
				await writeAssets(join(root, 'views', kind), [
					{ filename: `${id}.json`, content: json(view) },
				]);
				pending.push({ ...entry, name, occupied });
			}
		}
		// Amortize npm startup without staging the entire catalog's fonts at once.
		const batchSize = 24;
		for (let i = 0; i < ids.length; i += batchSize) {
			const batch = ids.slice(i, i + batchSize);
			const pending: PendingPackage[] = [];
			// Each family fetches up to six objects concurrently.
			await forEachConcurrent(batch, (id) => prepareFamily(id, pending), 3);
			for (const kind of packageKinds) {
				const entries = pending.filter((entry) => entry.kind === kind);
				if (entries.length) {
					scopes.push(...(await pack(root, built, kind, entries)));
				}
			}
			await rm(built, { recursive: true, force: true });
			logger.info('Prepared families', {
				operation: 'release.prepare',
				prepared: i + batch.length,
				total: ids.length,
			});
		}
		scopes.sort(
			(a, b) => compareStrings(a.id, b.id) || compareStrings(a.kind, b.kind),
		);
		const release: Release = {
			schemaVersion: 2,
			baseline: base.fingerprint,
			registry: frozen.registry,
			scopes,
			deprecations,
		};
		const manifest = json(release);
		await writeFile(join(root, 'manifest.json'), manifest);
		const selection = selectionDigest(release);
		if (!selection) {
			throw new Error('Missing registry selection');
		}
		const verified = await verifyRelease(
			root,
			{
				releaseDigest: sha256(manifest),
				selectionDigest: selection,
			},
			dispatch ? undefined : join(root, 'generated'),
		);
		return { ...verified, selection, base };
	});
	logger.info('Verified packages', {
		operation: 'release.verify',
		packages: result.changed.length,
		deprecations: result.deprecations?.length ?? 0,
		releaseDigest: result.releaseDigest,
	});
	return result;
}

// Only the repository-dispatch job can hand a release to its own publish job.
if (import.meta.main) {
	const { GITHUB_OUTPUT, RUNNER_TEMP, REVISION, CATALOG_FILES } = process.env;
	if (!GITHUB_OUTPUT || !RUNNER_TEMP || !REVISION || !CATALOG_FILES) {
		throw new Error('Missing catalog job context');
	}
	const repository = process.cwd();
	const catalog = await loadArtifactCatalog();
	let result = revisionStatus(RevisionSchema.parse(REVISION), catalog.revision);
	if (result.status === 'current') {
		result = checkReleaseInputs(repository, CATALOG_FILES);
	}
	if (result.status === 'current') {
		result = checkSnapshotInputs(repositoryRoot, catalog.revision);
	}
	if (result.status === 'superseded') {
		console.log('Skipping superseded release:', result.reason);
	} else {
		const out = join(RUNNER_TEMP, 'release');
		const phase = process.env.RELEASE_PHASE;
		if (phase !== undefined && phase !== 'warnings' && phase !== 'packages') {
			throw new Error('Unknown release phase');
		}
		const release = await preparePhase(repository, out, { catalog, phase });
		if (release) {
			const { selection, releaseDigest, changed, deprecations } = release;
			await appendFile(
				GITHUB_OUTPUT,
				`selection=${selection}\nrelease=${releaseDigest}\nchanged=${changed.length + (deprecations?.length ?? 0)}\n`,
			);
		}
	}
}
