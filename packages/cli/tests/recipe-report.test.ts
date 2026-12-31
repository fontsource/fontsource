import assert from 'node:assert/strict';
import {
	mkdir,
	mkdtempDisposable,
	readdir,
	readFile,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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
	await using root = await mkdtempDisposable(join(tmpdir(), 'recipe-review-'));
	await expect(
		cli('recipes', 'update', 'one', '--out', root.path),
	).rejects.toMatchObject({ code: 'EEXIST' });
});

it('the completed review bundles verified families and reports failures as text', async () => {
	await using root = await mkdtempDisposable(join(tmpdir(), 'recipe-report-'));
	const output = join(root.path, 'review');
	await mkdir(output);
	const report = new RecipeReport(output);
	const repository = 'example/fonts';
	for (const id of ['sans', 'serif']) {
		const source = join(root.path, id);
		await mkdir(join(source, 'sources', id), { recursive: true });
		await mkdir(join(source, 'recipes'));
		await writeFile(join(source, 'recipes', `${id}.lock`), id);
		await writeFile(join(source, 'sources', id, 'metadata.json'), '{}');
		await report.add(
			id,
			source,
			{
				repository,
				fonts: {
					[id]: {
						tag: 'v1',
						acceptedRevision: id === 'serif' ? 'a'.repeat(40) : undefined,
						originals: { 'files/Old.ttf': 'a' },
					},
				},
			},
			{
				repository,
				fonts: {
					[id]: { tag: 'v2/@team', originals: { 'files/New.ttf': 'b' } },
				},
			},
			{ added: ['Other@team.ttf'], removed: [] },
		);
	}
	report.fail('broken', new Error('missing ZIP @team\nprivate diagnostics'));
	assert.deepEqual(await readdir(output), ['updates']);
	await report.finish(3);
	const body = await readFile(join(output, 'report.md'), 'utf8');
	assert.match(body, /2 updates available, 1 failed/);
	assert.match(body, /releases\/tag\/v2%2F%40team/);
	assert.match(body, /accepted .*github\.com\/example\/fonts\/commit\/a{40}/);
	assert.match(body, /broken.*missing ZIP/);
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
