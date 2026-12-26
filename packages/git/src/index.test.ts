import { mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { expect, it, onTestFinished } from 'vitest';

import {
	changedPaths,
	fetchMain,
	fetchRevision,
	getGitRevision,
	runGitText,
} from './index.ts';

it('compares pinned trees in a shallow checkout, including both sides of a rename', async () => {
	const root = await mkdtemp(join(tmpdir(), 'git-snapshot-'));
	onTestFinished(() => rm(root, { recursive: true, force: true }));
	const remote = join(root, 'remote');
	const checkout = join(root, 'checkout');
	runGitText(root, ['init', '-q', '--initial-branch=main', remote]);
	const commit = () => {
		runGitText(remote, ['add', '.']);
		runGitText(remote, [
			'-c',
			'user.name=Test',
			'-c',
			'user.email=test@example.com',
			'commit',
			'-qm',
			'snapshot',
		]);
		return getGitRevision(remote);
	};
	await writeFile(join(remote, 'source'), 'original');
	const first = commit();
	await rename(join(remote, 'source'), join(remote, 'renamed'));
	const second = commit();
	runGitText(root, [
		'clone',
		'--depth=1',
		pathToFileURL(remote).href,
		checkout,
	]);
	fetchRevision(checkout, first);
	expect(changedPaths(checkout, first, second, ['.'])).toEqual([
		'renamed',
		'source',
	]);
	await writeFile(join(remote, 'later'), 'new');
	const third = commit();
	expect(fetchMain(checkout)).toBe(third);
	expect(getGitRevision(checkout)).toBe(second);
	expect(changedPaths(checkout, second, third, ['source'])).toEqual([]);
	expect(() => changedPaths(checkout, first, '0'.repeat(40), ['.'])).toThrow();
});
