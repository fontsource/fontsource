import { rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { temporaryDirectory } from '@fontsource-utils/testing/files';
import { commitAll, createGitRepository } from '@fontsource-utils/testing/git';
import { expect, it } from 'vitest';

import {
	changedPaths,
	fetchMain,
	fetchRevision,
	getGitRevision,
	openGitSnapshot,
	openGitTree,
	runGitText,
	workingTreeChanges,
} from './index.ts';

it('reads committed paths literally, including whitespace and non-ASCII names', async () => {
	const root = await createGitRepository('git-paths');
	const filename = ' 字体.ttf';
	await writeFile(join(root, filename), 'font');
	const snapshot = openGitSnapshot(root, commitAll(root, 'add font'));
	expect(snapshot.paths).toEqual([filename]);
	expect(snapshot.read(filename).toString()).toBe('font');
	await rename(join(root, filename), join(root, 'untracked'));
	expect(workingTreeChanges(root, 'HEAD')).toEqual([filename, 'untracked']);
});

it('compares pinned trees in a shallow checkout, including both sides of a rename', async () => {
	const remote = await createGitRepository('git-remote');
	const checkout = await temporaryDirectory('git-checkout');
	await writeFile(join(remote, 'source'), 'original');
	const first = commitAll(remote, 'initial snapshot');
	await rename(join(remote, 'source'), join(remote, 'renamed'));
	const second = commitAll(remote, 'rename source');
	runGitText(checkout, ['clone', '--depth=1', pathToFileURL(remote).href, '.']);
	expect(openGitTree(checkout, second).read('renamed').toString()).toBe(
		'original',
	);
	expect(() => openGitSnapshot(checkout, second)).toThrow(
		'complete Git history',
	);
	fetchRevision(checkout, first);
	expect(changedPaths(checkout, first, second, ['.'])).toEqual([
		'renamed',
		'source',
	]);
	await writeFile(join(remote, 'later'), 'new');
	const third = commitAll(remote, 'add file after clone');
	expect(fetchMain(checkout)).toBe(third);
	expect(getGitRevision(checkout)).toBe(second);
	expect(changedPaths(checkout, second, third, ['source'])).toEqual([]);
	expect(() => changedPaths(checkout, first, '0'.repeat(40), ['.'])).toThrow();
});
