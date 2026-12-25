import { execFileSync } from 'node:child_process';
import { mkdir, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { packagePaths } from './baseline.ts';
import { prepareRelease } from './release.ts';

// Only the hosted dry run stages changes. Its checkout contains descriptors,
// not complete package directories, so remove old previews from the index too.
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
	if (previous.length) {
		execFileSync('git', ['rm', '-qr', '--sparse', '--pathspec-from-file=-'], {
			cwd: repository,
			input: previous.join('\n'),
		});
	}
	const generated = join(out, 'generated');
	for (const path of targets) {
		const dest = join(repository, path);
		await mkdir(dirname(dest), { recursive: true });
		await rename(join(generated, path), dest);
	}
	if (targets.length) {
		execFileSync('git', ['add', '--sparse', '-f', '--pathspec-from-file=-'], {
			cwd: repository,
			input: targets.join('\n'),
		});
	}
	await rm(generated, { recursive: true, force: true });
}

if (import.meta.main) {
	const repository = '.font-files';
	const out = 'release';
	await stagePreviews(repository, out, await prepareRelease(repository, out));
}
