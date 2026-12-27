import { mkdir, mkdtempDisposable, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { onTestFinished } from 'vitest';

export const temporaryDirectory = async (
	name: string,
	parent = tmpdir(),
): Promise<string> => {
	const directory = await mkdtempDisposable(join(parent, `${name}-`));
	onTestFinished(directory.remove);
	return directory.path;
};

export const writeFixture = async (
	root: string,
	path: string,
	contents: string | Uint8Array,
): Promise<void> => {
	const output = join(root, path);
	await mkdir(dirname(output), { recursive: true });
	await writeFile(output, contents);
};
