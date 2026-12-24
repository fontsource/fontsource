import { join } from 'node:path';

import { readJson } from '@fontsource-utils/packager/storage';
import { liveRevision } from '@fontsource-utils/registry/catalog';
import { Sha256Schema } from '@fontsource-utils/registry/views';
import { z } from 'zod';

import { loadBaseline } from './baseline.ts';

// Run before exposing npm credentials. The uploader separately verifies both seals and all archives.
export async function checkReleaseBaseline(
	repository: string,
	root: string,
	revision: string,
) {
	const manifest = z
		.object({
			baseline: Sha256Schema,
			registry: z.object({ registryRevision: z.string() }),
		})
		.parse(await readJson(join(root, 'manifest.json')));
	if (
		manifest.registry.registryRevision !== revision ||
		(await liveRevision()) !== revision
	) {
		throw new Error('Registry revision changed. Prepare a fresh release.');
	}
	if ((await loadBaseline(repository)).fingerprint !== manifest.baseline) {
		throw new Error('Package baseline changed');
	}
}

if (import.meta.main) {
	const { REVISION, RUNNER_TEMP } = process.env;
	if (!REVISION || !RUNNER_TEMP) {
		throw new Error('Missing catalog job context');
	}
	await checkReleaseBaseline(
		process.cwd(),
		join(RUNNER_TEMP, 'release'),
		REVISION,
	);
}
