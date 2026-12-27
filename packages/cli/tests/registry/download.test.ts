import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { packageManifest } from '@fontsource-utils/registry/testing/publication';
import { expect, it } from 'vitest';

import { cli } from '../../src/commands';
import { createCliWorkspace, mockDownloadRegistry } from '../fixtures/registry';

it('builds the full catalog and rebuilds pinned packages offline', async () => {
	const root = await createCliWorkspace();
	const out = join(root, 'packages');
	const { requests, bytes, css, font, base, artifact, revision } =
		mockDownloadRegistry();
	await cli('build', '--all', '--out', out);
	expect(requests.slice(0, 2)).toEqual([
		'/v1/registry/revision',
		`/v1/registry/families?revision=${revision}`,
	]);
	const pkg = join(out, 'static/new-math');
	expect(await readFile(join(pkg, font))).toEqual(bytes);
	expect(await readFile(join(pkg, 'index.css'), 'utf8')).toBe(css);
	expect(
		JSON.parse(
			await readFile(join(out, 'inventory/static/new-math.json'), 'utf8'),
		),
	).toMatchObject({
		artifact,
		manifest: packageManifest,
		css: { 'index.css': createHash('sha256').update(css).digest('hex') },
	});
	await expect(cli('build', 'new-math', '--out', out)).rejects.toThrow(
		'already exists',
	);
	expect(await readFile(join(pkg, 'index.css'), 'utf8')).toBe(css);

	requests.length = 0;
	const reproduced = join(root, 'reproduced');
	await cli('build', '--from', out, '--offline', '--out', reproduced);
	expect(
		await readFile(join(reproduced, 'static/new-math/index.css'), 'utf8'),
	).toBe(css);
	await expect(cli('verify', reproduced)).resolves.toEqual({ families: 1 });
	await writeFile(
		join(reproduced, 'static/new-math', font),
		Buffer.alloc(bytes.length),
	);
	await expect(cli('verify', reproduced)).rejects.toThrow('integrity mismatch');
	expect(requests).toEqual([]);
	const warm = join(root, 'warm');
	await cli('build', 'new-math', '--out', warm);
	expect(await readFile(join(warm, 'static/new-math', font))).toEqual(bytes);
	expect(requests).toEqual([
		`${base}/static`,
		`${base}/variable?artifact=${artifact}`,
	]);
	const hash = createHash('sha256').update(bytes).digest('hex');
	await writeFile(
		join(root, 'fontsource', 'objects', hash.slice(0, 2), hash),
		Buffer.alloc(bytes.length),
	);
	const failed = join(root, 'failed');
	await expect(cli('build', 'new-math', '--out', failed)).rejects.toThrow(
		'artifact integrity mismatch',
	);
	await expect(readdir(failed)).rejects.toMatchObject({ code: 'ENOENT' });
});

it.each([
	['missing', 'new-math: no completed artifacts'],
	['corrupt', 'artifact integrity mismatch'],
	['incomplete', 'missing completed artifacts'],
	['mixed', 'artifact identity mismatch'],
] as const)(
	'discards incomplete output for %s assets',
	async (failure, message) => {
		const root = await createCliWorkspace();
		mockDownloadRegistry(failure);
		await expect(
			cli('build', '--all', '--out', join(root, 'out')),
		).rejects.toThrow(message);
		expect(await readdir(root)).toEqual([]);
	},
);

it('rejects invalid selections and removed options before any request', async () => {
	await expect(cli('build')).rejects.toThrow('IDs or --all');
	await expect(cli('build', '--all', 'new-math')).rejects.toThrow(
		'IDs or --all',
	);
	await expect(cli('build', '--without-fonts', 'new-math')).rejects.toThrow();
	await expect(cli('build', '--from', 'dist', 'new-math')).rejects.toThrow(
		'Specify',
	);
	await expect(cli('render', 'new-math')).rejects.toThrow(/unknown command/i);
	await expect(cli('verify', 'sources/example', '--all')).rejects.toThrow(
		'Usage',
	);
	await expect(cli('inspect', 'a.ttf', 'b.ttf')).rejects.toThrow('Usage');
	await expect(cli('fetch', 'new-math')).rejects.toThrow(/unknown command/i);
	await expect(cli('build', 'new-math', '--offline')).rejects.toThrow(
		'--offline',
	);
});
