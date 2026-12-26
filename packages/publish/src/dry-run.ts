import { rm } from 'node:fs/promises';
import { join } from 'node:path';

import { packagePaths } from './baseline.ts';
import { prepareRelease } from './release.ts';
import { stagePackages } from './stage.ts';

export async function stagePreviews(
	repository: string,
	out: string,
	{
		base,
		changed,
	}: Pick<Awaited<ReturnType<typeof prepareRelease>>, 'base' | 'changed'>,
) {
	const previous = [...base.editions.values()]
		.filter((entry) => entry.preview)
		.flatMap(packagePaths);
	const targets = changed
		.filter(({ name }) => base.editions.get(name)?.preview !== false)
		.flatMap(packagePaths);
	const generated = join(out, 'generated');
	await stagePackages(repository, generated, previous, targets);
	await rm(generated, { recursive: true, force: true });
}

if (import.meta.main) {
	const repository = '.font-files';
	const out = 'release';
	await stagePreviews(repository, out, await prepareRelease(repository, out));
}
