import { appendFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
	digest,
	json,
	packageName,
	writeAssets,
} from '@fontsource-utils/packager';
import { registryUrl } from '@fontsource-utils/packager/download';
import { reviewPackage } from '@fontsource-utils/packager/replay';
import { forEachConcurrent, stage } from '@fontsource-utils/packager/storage';
import { loadArtifactCatalog } from '@fontsource-utils/registry/catalog';
import { compareStrings } from '@fontsource-utils/registry/content';

import { loadBaseline } from './baseline.ts';
import { prepareRegistryPackages } from './prepared-packages.ts';
import { compareLatest, npmPackage } from './publish.ts';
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

async function availableVersion(name: string, version: string, hash: string) {
	while (true) {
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
			if (!latest || compareLatest(latest.version, version) <= 0) {
				return { version, integrity: published.dist.integrity };
			}
		}
		version = incrementLast(version);
	}
}

export async function prepareRelease(
	fontFiles: string,
	out: string,
	run?: { revision: string } | { review: string },
) {
	const base = await loadBaseline(fontFiles);
	const { revision, eligible: ids } = await loadArtifactCatalog(registryUrl);
	if (run && 'revision' in run && revision !== run.revision) {
		throw new Error(
			`Expected registry revision ${run.revision}, got ${revision}`,
		);
	}
	if (!ids.length) {
		throw new Error('No eligible candidates');
	}
	ids.sort();
	const result = await stage(out, async (root) => {
		const scopes: Release['scopes'] = [];
		const work = join(root, 'work');
		const from = join(work, 'registry');
		const frozen = await prepareRegistryPackages(ids, revision, from);
		const built = join(work, 'packages');
		async function prepareFamily(id: string, pending: PendingPackage[]) {
			let found = false;
			for (const kind of ['static', 'variable'] as const) {
				const name = packageName(id, kind === 'variable');
				const expected = frozen.scopes.get(name);
				const review = await reviewPackage(
					join(from, kind, id),
					join(from, 'inventory', kind, `${id}.json`),
					id,
					kind,
				);
				if (
					expected?.hash !== review?.hash ||
					expected?.artifact !== review?.artifact
				) {
					throw new Error(
						`${name}: candidate does not match frozen registry inputs`,
					);
				}
				if (!review) {
					continue;
				}
				found = true;
				const { hash, artifact } = review;
				const scope = { id, kind, artifact, hash };
				if (base.exclude.has(name)) {
					scopes.push({ ...scope, status: 'excluded' });
					continue;
				}
				if (base.stampedPackage(id, kind)?.metadata.publishHash === hash) {
					scopes.push({ ...scope, status: 'unchanged' });
					continue;
				}
				const destination = base.destination(
					id,
					kind,
					review.metadata.provider,
				);
				const previous = base.published[id]?.[kind];
				const next =
					previous && Number.parseInt(previous, 10) >= 6
						? incrementLast(previous)
						: '6.0.0';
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
				await review.write({
					out: built,
					version,
				});
				const { metadata, manifest } = review.inventory;
				await writeAssets(join(root, 'views', kind), [
					{ filename: `${id}.json`, content: json({ metadata, manifest }) },
				]);
				pending.push({ ...entry, name, occupied });
			}
			if (!found) {
				throw new Error(`Missing package ${id}`);
			}
		}
		// Amortize npm startup without staging the entire catalog's fonts at once.
		const batchSize = 24;
		let ready = 0;
		for (let i = 0; i < ids.length; i += batchSize) {
			const batch = ids.slice(i, i + batchSize);
			const pending: PendingPackage[] = [];
			// Each family fetches up to six objects concurrently.
			await forEachConcurrent(batch, (id) => prepareFamily(id, pending), 3);
			for (const kind of ['static', 'variable'] as const) {
				const entries = pending.filter((entry) => entry.kind === kind);
				if (entries.length) {
					scopes.push(...(await pack(root, built, kind, entries)));
				}
			}
			await rm(built, { recursive: true, force: true });
			console.log(`Prepared ${i + batch.length}/${ids.length} families`);
			// Finish whole families. The confirmed commit wakes the next batch.
			ready += pending.length;
			if (run && 'revision' in run && ready >= 240) {
				break;
			}
		}
		scopes.sort(
			(a, b) => compareStrings(a.id, b.id) || compareStrings(a.kind, b.kind),
		);
		await rm(work, { recursive: true, force: true });
		const release: Release = {
			schemaVersion: 2,
			baseline: base.fingerprint,
			registry: frozen.registry,
			scopes,
		};
		const manifest = json(release);
		await writeFile(join(root, 'manifest.json'), manifest);
		const selection = selectionDigest(release);
		if (!selection) {
			throw new Error('Missing registry selection');
		}
		return verifyRelease(
			root,
			{
				releaseDigest: digest(manifest),
				selectionDigest: selection,
			},
			run && 'review' in run ? run.review : undefined,
		);
	});
	console.log(
		`Verified ${result.changed.length} packages. Release SHA-256: ${result.releaseDigest}`,
	);
	return { ...result, replaced: base.replacedPaths(result.changed) };
}

// Only the repository-dispatch job can hand a release to its own publish job.
if (import.meta.main) {
	const { GITHUB_OUTPUT, RUNNER_TEMP, REVISION } = process.env;
	if (!GITHUB_OUTPUT || !RUNNER_TEMP || !REVISION) {
		throw new Error('Missing catalog job context');
	}
	const { selection, releaseDigest, changed } = await prepareRelease(
		process.cwd(),
		join(RUNNER_TEMP, 'release'),
		{ revision: REVISION },
	);
	if (!selection) {
		throw new Error('Missing registry selection');
	}
	await appendFile(
		GITHUB_OUTPUT,
		`selection=${selection}\nrelease=${releaseDigest}\nchanged=${changed.length}\n`,
	);
}
