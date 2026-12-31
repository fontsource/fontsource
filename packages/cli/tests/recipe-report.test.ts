import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
	temporaryDirectory,
	writeFixture,
} from '@fontsource-utils/testing/files';
import { expect, it } from 'vitest';

import { RecipeReport } from '../src/commands/recipe-report.ts';
import { cli } from '../src/commands.ts';

it('requires an explicit update target and never overwrites a review', async () => {
	await expect(cli('recipes', 'update')).rejects.toThrow(
		'Specify a recipe or --all',
	);
	await expect(cli('recipes', 'update', 'one', '--all')).rejects.toThrow(
		'Specify a recipe or --all',
	);
	await expect(cli('recipes', 'check', '')).rejects.toThrow('Specify a recipe');
	await expect(cli('recipes', 'lock', 'one', '--tag', 'v2')).rejects.toThrow(
		'unknown option',
	);
	const root = await temporaryDirectory('recipe-review');
	await expect(
		cli('recipes', 'update', 'one', '--out', root),
	).rejects.toMatchObject({ code: 'EEXIST' });
});

it('the completed review bundles verified families and reports failures as text', async () => {
	const root = await temporaryDirectory('recipe-report');
	const output = await temporaryDirectory('review', root);
	const report = new RecipeReport(output);
	const repository = 'example/fonts';
	for (const id of ['sans', 'serif']) {
		const directory = join(root, id);
		await writeFixture(directory, `recipes/${id}.lock`, id);
		await writeFixture(directory, `sources/${id}/metadata.json`, '{}');
		// Only families returned by the recipe check belong in the review.
		await writeFixture(directory, 'sources/unstaged/metadata.json', '{}');
		const pin = {
			source: 'repository' as const,
			revision: 'c'.repeat(40),
			published: '2026-01-01T00:00:00Z',
		};
		const before = {
			...pin,
			tag: 'v1',
			acceptedRevision: id === 'serif' ? 'a'.repeat(40) : undefined,
			originals: { 'files/Old.ttf': 'a' },
		};
		const after = {
			...pin,
			tag: 'v2/@team',
			originals: { 'files/New.ttf': 'b' },
		};
		await report.add({
			key: id,
			directory,
			families: [{ id, name: id, changed: ['files/Old.ttf', 'files/New.ttf'] }],
			accepted: { repository, fonts: { [id]: before, unstaged: before } },
			proposed: { repository, fonts: { [id]: after, unstaged: before } },
			inventory: { added: ['Other@team.ttf'], removed: [] },
		});
	}
	report.fail(
		'broken/sans',
		new Error('missing ZIP @team\nprivate diagnostics'),
	);
	report.fail('broken/serif', new Error('changed license'));
	assert.deepEqual(await readdir(output), ['updates']);
	await report.finish({
		keys: ['sans', 'serif', 'broken'],
		unchanged: 0,
		failed: ['broken'],
	});
	expect(
		JSON.parse(await readFile(join(output, 'review.json'), 'utf8')),
	).toMatchObject({
		keys: ['sans', 'serif', 'broken'],
		failed: ['broken'],
		updates: [
			{ key: 'sans', name: 'sans', added: 1, removed: 1, modified: 0 },
			{ key: 'serif', name: 'serif', added: 1, removed: 1, modified: 0 },
		],
	});
	const body = await readFile(join(output, 'report.md'), 'utf8');
	assert.match(body, /2 updates available, 1 failed/);
	assert.match(body, /releases\/tag\/v2%2F%40team/);
	assert.match(body, /accepted .*github\.com\/example\/fonts\/commit\/a{40}/);
	assert.match(body, /broken\/sans.*missing ZIP/);
	assert.match(body, /broken\/serif.*changed license/);
	assert.match(body, /added `files\/New.ttf`/);
	assert.match(body, /removed `files\/Old.ttf`/);
	assert.match(body, /upstream added 1: `Other\?team.ttf`/);
	assert.doesNotMatch(body, /@team|private diagnostics/);
	assert.deepEqual((await readdir(join(output, 'updates/recipes'))).sort(), [
		'sans.lock',
		'serif.lock',
	]);
	assert.deepEqual((await readdir(join(output, 'updates/sources'))).sort(), [
		'sans',
		'serif',
	]);
});
