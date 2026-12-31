import { execFileSync, spawnSync } from 'node:child_process';
import { copyFile } from 'node:fs/promises';
import { join } from 'node:path';

import { writeFixture } from '@fontsource-utils/testing/files';
import { createGitRepository } from '@fontsource-utils/testing/git';
import { expect, it } from 'vitest';

it('only permits preview edits for unpublished and legacy versions without a workspace install', async () => {
	const cwd = await createGitRepository('preview-write');
	await copyFile(
		new URL('../scripts/check-previews.ts', import.meta.url),
		join(cwd, 'check.ts'),
	);
	const path = 'fonts/google/static/abel/index.css';
	await writeFixture(cwd, path, 'preview');
	execFileSync('git', ['add', path], { cwd });
	const run = async (version: unknown, variable?: string) => {
		await writeFixture(
			cwd,
			'metadata/published.json',
			JSON.stringify({ abel: { static: version, variable } }),
		);
		// The write job runs plain Node without pnpm's module loader.
		return spawnSync(process.execPath, ['check.ts'], {
			cwd,
			encoding: 'utf8',
			env: { PATH: process.env.PATH },
		});
	};
	const unpublished = await run(undefined);
	expect(unpublished.status, unpublished.stderr).toBe(0);
	for (const version of ['6.0.0', '6.0.0-rc.1', '5.09.0', '5.2.01', null]) {
		const result = await run(version);
		expect(result.status).not.toBe(0);
		expect(result.stderr).toContain(
			'Refusing to change confirmed static package abel',
		);
	}
	const variablePath = 'metadata/artifacts/variable/abel.json';
	await writeFixture(cwd, variablePath, '{}');
	execFileSync('git', ['add', variablePath], { cwd });
	expect((await run('5.2.0')).status).toBe(0);
	expect((await run('5.2.0', '5.2.0')).stderr).toContain(
		'Refusing to change confirmed variable package abel',
	);
	await writeFixture(cwd, 'other.txt', 'unexpected');
	execFileSync('git', ['add', 'other.txt'], { cwd });
	expect((await run('5.2.0')).stderr).toContain(
		'Unexpected preview path or file type',
	);
});
