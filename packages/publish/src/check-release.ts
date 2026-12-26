import { appendFile } from 'node:fs/promises';
import { join } from 'node:path';

import { RevisionSchema } from '@fontsource-utils/formats/registry';
import { Sha256Schema } from '@fontsource-utils/formats/views';
import { readJson } from '@fontsource-utils/packager/storage';
import {
	checkReleaseInputs,
	revisionStatus,
} from '@fontsource-utils/pipeline/freshness';
import { liveRevision } from '@fontsource-utils/registry/catalog';
import { z } from 'zod';

import { loadBaseline } from './baseline.ts';

// Run before exposing npm credentials. Mismatched seals are not supersession.
export async function checkReleaseBaseline(
	repository: string,
	root: string,
	revision: string,
) {
	const manifest = z
		.object({
			baseline: Sha256Schema,
			registry: z.object({ registryRevision: RevisionSchema }),
		})
		.parse(await readJson(join(root, 'manifest.json')));
	if (manifest.registry.registryRevision !== revision) {
		throw new Error('Release does not match the dispatched registry revision');
	}
	if ((await loadBaseline(repository)).fingerprint !== manifest.baseline) {
		throw new Error('Package baseline changed');
	}
	return revisionStatus(revision, await liveRevision());
}

if (import.meta.main) {
	const { REVISION, RUNNER_TEMP, CATALOG_FILES, GITHUB_OUTPUT } = process.env;
	if (!REVISION || !RUNNER_TEMP || !CATALOG_FILES || !GITHUB_OUTPUT) {
		throw new Error('Missing catalog job context');
	}
	const root = process.cwd();
	const baseline = await checkReleaseBaseline(
		root,
		join(RUNNER_TEMP, 'release'),
		REVISION,
	);
	const result =
		baseline.status === 'current'
			? checkReleaseInputs(root, CATALOG_FILES)
			: baseline;
	if (result.status === 'current') {
		await appendFile(GITHUB_OUTPUT, 'current=true\n');
	} else {
		console.log('Skipping superseded release:', result.reason);
	}
}
