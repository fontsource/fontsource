import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { withFontContext } from '@fontsource-utils/core';
import { consola } from 'consola';

import {
	changedArtifacts,
	createArchivePlan,
	type Manifest,
	type Pointers,
} from './catalog/plan.ts';
import { forEachConcurrent } from './concurrency.ts';
import { registryData, repositoryRoot } from './data.ts';
import { assertGitPathClean, getGitRevision } from './git.ts';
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

const logger = consola.withTag('registry');

// Recompute the required handoff from immutable data, even if CI lost a matrix output.
export async function promoteArchive(
	registryRevision: string,
	directory: string,
	{ etag, previous }: { etag: string; previous?: Pointers },
) {
	await readManifest(registryRevision);
	const { pointers, hash } = await readPreparedCatalog(registryRevision);
	for (const { shard, fonts } of changedArtifacts(pointers, previous).include) {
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
	logger.start(`Planning snapshot ${registryRevision}`);
	const plan = await createArchivePlan(root, registryRevision, baseline);
	const { objects, previewSources: previews } = plan;
	logger.start(`Processing ${objects.length} archive objects`);
	let processed = 0;
	await forEachConcurrent(
		objects,
		async (object) => {
			await putObject(object);
			processed += 1;
			if (processed % 500 === 0 && processed < objects.length) {
				logger.info(`Processed ${processed}/${objects.length} archive objects`);
			}
		},
		CONCURRENCY,
	);
	logger.success(`Processed ${objects.length} archive objects`);

	if (previews.length) {
		logger.start(`Archiving ${previews.length} full-source WOFF2 previews`);
		await withFontContext(async (ctx) => {
			// Compress one source at a time to bound WASM memory for large CJK fonts.
			for (const [index, source] of previews.entries()) {
				await putSourcePreview(ctx, source);
				if ((index + 1) % 500 === 0) {
					logger.info(`Processed ${index + 1}/${previews.length} previews`);
				}
			}
		});
	}
	// A snapshot becomes readable only after its objects and index are complete.
	await putObject(plan.index);
	await putObject(plan.manifest);
	logger.success(`Archived snapshot ${registryRevision}`);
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
	stage,
	promote,
}: {
	base: string;
	full?: boolean;
	stage?: boolean;
	promote?: string;
}) {
	assertGitPathClean(repositoryRoot, 'registry/data');
	const revision = getGitRevision(repositoryRoot);
	if (!base || Boolean(stage) === Boolean(promote)) {
		throw new Error(
			'Specify --base <live-revision> [--full] and either --stage or --promote <shard-directory>',
		);
	}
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
	const pointers = full ? undefined : await readBaseline(base, live);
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
