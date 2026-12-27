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
	runGitText,
} from './index.ts';

it('compares pinned trees in a shallow checkout, including both sides of a rename', async () => {
	const remote = await createGitRepository('git-remote');
	const checkout = await temporaryDirectory('git-checkout');
	await writeFile(join(remote, 'source'), 'original');
	const first = commitAll(remote, 'initial snapshot');
	await rename(join(remote, 'source'), join(remote, 'renamed'));
	const second = commitAll(remote, 'rename source');
	runGitText(checkout, ['clone', '--depth=1', pathToFileURL(remote).href, '.']);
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
