import { appendFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import {
	digest,
	json,
	packageName,
	writeAssets,
} from '@fontsource-utils/packager';
import { registryUrl } from '@fontsource-utils/packager/download';
import { localIds, reviewPackage } from '@fontsource-utils/packager/replay';
import { forEachConcurrent, stage } from '@fontsource-utils/packager/storage';
import {
	isDefaultArtifact,
	loadArtifactCatalog,
} from '@fontsource-utils/registry/catalog';
import { compareStrings } from '@fontsource-utils/registry/content';
import { IdSchema } from '@fontsource-utils/registry/views';
import { z } from 'zod';

import { loadBaseline } from './baseline.ts';
import { prepareRegistryPackages } from './prepared-packages.ts';
import { npmPackage } from './publish.ts';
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
			return { version, integrity: published.dist.integrity };
		}
		version = incrementLast(version);
	}
}

export interface ReleaseOptions {
	fontFiles: string;
	out: string;
	expectedRevision?: string;
	packages?: string;
	cache?: string;
	offline?: boolean;
	batchLimit?: number;
}

// Only called for a fresh dry run. Publication never selects versions or packs files.
export async function prepareRelease(
	requested: string[],
	options: ReleaseOptions,
) {
	const { packages, offline, out } = options;
	if (offline && !packages) {
		throw new Error('Offline builds require --packages');
	}
	const base = await loadBaseline(resolve(options.fontFiles), {
		index: packages ? 'optional' : 'required',
	});
	const catalog = packages ? undefined : await loadArtifactCatalog(registryUrl);
	// A catalog run can require its own promotion, never select an unpublished snapshot.
	if (
		options.expectedRevision !== undefined &&
		catalog?.revision !== options.expectedRevision
	) {
		throw new Error(
			`Expected registry revision ${options.expectedRevision}, got ${catalog?.revision}`,
		);
	}
	const ids = requested.length
		? z.array(IdSchema).parse([...new Set(requested)])
		: catalog
			? catalog.eligible
			: (await localIds(resolve(packages ?? ''))).filter(isDefaultArtifact);
	if (!ids.length) {
		throw new Error('No eligible candidates');
	}
	if (
		catalog &&
		ids.some((id) => !catalog.catalog.has(id) || !isDefaultArtifact(id))
	) {
		throw new Error(
			'Requested family is missing or held from official releases',
		);
	}
	ids.sort();
	const result = await stage(out, async (root) => {
		const scopes: Release['scopes'] = [];
		const work = join(root, 'work');
		const from = packages ? resolve(packages) : join(work, 'registry');
		const frozen = catalog
			? await prepareRegistryPackages(ids, catalog.revision, from)
			: undefined;
		const built = join(work, 'packages');
		async function prepareFamily(id: string, pending: PendingPackage[]) {
			let found = false;
			for (const kind of ['static', 'variable'] as const) {
				const name = packageName(id, kind === 'variable');
				const expected = frozen?.scopes.get(name);
				const review = await reviewPackage(from, id, kind);
				if (
					frozen &&
					(expected?.hash !== review?.hash ||
						expected?.artifact !== review?.artifact)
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
				const { version, integrity: occupied } = offline
					? { version: next, integrity: undefined }
					: await availableVersion(name, next, hash);
				const entry = {
					...scope,
					status: 'ready' as const,
					destination,
					version,
				};
				await review.write({
					out: built,
					offline,
					cache: options.cache,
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
			if (options.batchLimit && ready >= options.batchLimit) {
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
			registry: frozen?.registry ?? null,
			scopes,
		};
		const manifest = json(release);
		await writeFile(join(root, 'manifest.json'), manifest);
		const selection = selectionDigest(release);
		return verifyRelease(
			root,
			selection
				? { approveRelease: digest(manifest), approveSelection: selection }
				: undefined,
		);
	});
	const { selection, releaseDigest } = result;
	console.log(
		selection
			? `Registry selection SHA-256: ${selection}`
			: 'Local packages: not eligible for publication',
	);
	console.log(`Release SHA-256: ${releaseDigest}`);
	return result;
}

// Only the repository-dispatch job can hand a release to its own publish job.
if (import.meta.main) {
	const { GITHUB_OUTPUT, RUNNER_TEMP, REVISION } = process.env;
	if (!GITHUB_OUTPUT || !RUNNER_TEMP || !REVISION) {
		throw new Error('Missing catalog job context');
	}
	const { selection, releaseDigest, changed } = await prepareRelease([], {
		fontFiles: process.cwd(),
		out: join(RUNNER_TEMP, 'release'),
		expectedRevision: REVISION,
		// Leave time for sequential npm uploads and confirmation on a hosted runner.
		batchLimit: 240,
	});
	if (!selection) {
		throw new Error('Missing registry selection');
	}
	await appendFile(
		GITHUB_OUTPUT,
		`selection=${selection}\nrelease=${releaseDigest}\nchanged=${changed.length}\n`,
	);
}
