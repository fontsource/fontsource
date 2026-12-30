import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { withFontContext } from '@fontsource-utils/core';
import { assertGitPathClean, getGitRevision } from '@fontsource-utils/git';
import { logger } from '@fontsource-utils/telemetry/logger';

import {
	changedArtifacts,
	createArchivePlan,
	type Manifest,
	type Pointers,
} from './catalog/plan.ts';
import { forEachConcurrent } from './concurrency.ts';
import { readDeprecations, registryData, repositoryRoot } from './data.ts';
import {
	putCurrentObject,
	putObject,
	putSourcePreview,
	readBaseline,
	readCurrentSnapshot,
	readManifest,
	readPreparedCatalog,
} from './r2.ts';
import { canonicalJson, readJson } from './shared.ts';

// Keep concurrent retries within the S3 client's shared retry budget.
const CONCURRENCY = 8;

// Recompute the required handoff from immutable data, even if CI lost a matrix output.
export async function promoteArchive(
	registryRevision: string,
	directory: string,
	{ etag, previous }: { etag: string; previous?: Pointers },
) {
	await readManifest(registryRevision);
	const { pointers, hash } = await readPreparedCatalog(registryRevision);
	const { include } = await changedArtifacts(pointers, previous);
	for (const { shard, fonts } of include) {
		const result = await readJson(join(directory, `shard-${shard}.json`));
		const expected = Object.fromEntries(fonts.map((id) => [id, pointers[id]]));
		if (!isDeepStrictEqual(result, expected)) {
			throw new Error(`Incomplete or mismatched artifact shard ${shard}`);
		}
	}
	await putCurrentObject(
		Buffer.from(canonicalJson({ schemaVersion: 1, registryRevision })),
		hash,
		etag,
	);
}

export const publishArchive = async (
	root: string,
	registryRevision: string,
	baseline: { previous?: Manifest; pointers?: Pointers } = {},
) => {
	const plan = await createArchivePlan(root, registryRevision, baseline);
	const { objects, previewSources: previews } = plan;
	const summary = {
		operation: 'registry.archive',
		revision: registryRevision,
		objects: objects.length,
		previews: previews.length,
	};
	logger.info('Archiving snapshot', summary);
	let uploaded = 0;
	await forEachConcurrent(
		objects,
		async (object) => {
			await putObject(object);
			uploaded++;
			if (uploaded % 500 === 0) {
				logger.info('Uploaded archive objects', { ...summary, uploaded });
			}
		},
		CONCURRENCY,
	);

	if (previews.length) {
		await withFontContext(async (ctx) => {
			// Compress one source at a time to bound WASM memory for large CJK fonts.
			for (const [index, source] of previews.entries()) {
				await putSourcePreview(ctx, source);
				if ((index + 1) % 500 === 0) {
					logger.info('Uploaded archive previews', {
						...summary,
						uploaded: index + 1,
					});
				}
			}
		});
	}
	// A snapshot becomes readable only after its objects and index are complete.
	await putObject(plan.index);
	await putObject(plan.manifest);
	logger.info('Archived snapshot', summary);
	return {
		matrix: plan.matrix,
		eligible: plan.eligible,
		objects: objects.length,
		previews: previews.length,
	};
};

export async function archiveRegistry({
	base,
	full,
	promote,
}: {
	base: string;
	full?: boolean;
	promote?: string;
}) {
	assertGitPathClean(repositoryRoot, 'registry/data');
	const revision = getGitRevision(repositoryRoot);
	const live = await readCurrentSnapshot();
	if (live.revision !== base) {
		// A successful switch may have lost its acknowledgement.
		if (
			promote &&
			live.revision === revision &&
			live.artifacts === (await readPreparedCatalog(revision)).hash
		) {
			return;
		}
		throw new Error('The live registry changed; replan the catalog update');
	}
	// A legacy pointer has no catalog to reuse. Verify every family on first cutover.
	let pointers = await readBaseline(base, live);
	// Full reconciliation rebuilds every eligible family, but retirement pins
	// must survive even a processor upgrade or a complete recheck.
	if (full && pointers) {
		const entries = await readDeprecations();
		pointers = Object.fromEntries(
			Object.entries(pointers).filter(([id]) => entries[id]?.retired),
		);
	}
	if (promote) {
		await promoteArchive(revision, promote, {
			etag: live.etag,
			previous: pointers,
		});
	} else {
		const previous = full ? undefined : await readManifest(base);
		return publishArchive(registryData, revision, {
			previous,
			pointers,
		});
	}
}
