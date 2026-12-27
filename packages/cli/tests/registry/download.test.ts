import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
	packageManifest,
	packageMetadata,
} from '@fontsource-utils/registry/testing/publication';
import { expect, it, vi } from 'vitest';

import { cli } from '../../src/commands';

const bytes = Buffer.from('verified web-font bytes');
const artifact = 'a'.repeat(64);
const revision = 'b'.repeat(40);
const base = '/v1/registry/families/new-math/artifacts';
const font = 'files/new-math-full-400-normal.woff2';
const css = `/* pinned */ @font-face{src:url('./${font}') format('woff2')}`;
const assets = new Map([
	['index.css', Buffer.from(css)],
	['400.css', Buffer.from(css)],
	[font, bytes],
]);

function prepared(
	kind: 'static' | 'variable',
	identity: string,
	both: boolean,
) {
	return {
		schemaVersion: 1,
		id: 'new-math',
		kind,
		artifact: identity,
		profile: 'test',
		metadata: {
			...packageMetadata,
			distribution: {
				...packageMetadata.distribution,
				variable: both
					? [
							{
								source: packageMetadata.previewSource,
								style: 'normal',
								axisKey: 'wght',
							},
						]
					: undefined,
			},
		},
		manifest: {
			...packageManifest,
			faces: packageManifest.faces.map((face) => ({
				...face,
				isVariable: kind === 'variable',
			})),
		},
		files: [...assets].map(([path, content]) => ({
			path,
			sha256: createHash('sha256').update(content).digest('hex'),
			size: content.length,
			url: `${base}/${kind}/${identity}/${path}`,
		})),
	};
}

function registry(failure?: 'corrupt' | 'incomplete' | 'mixed' | 'missing') {
	const requests: string[] = [];
	vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
		const url = new URL(new Request(input).url);
		const path = url.pathname + url.search;
		requests.push(path);
		if (path === '/v1/registry/revision') {
			return Response.json({ revision });
		}
		if (path === `/v1/registry/families?revision=${revision}`) {
			return Response.json([{ id: 'new-math' }], {
				headers: { 'X-Registry-Revision': revision },
			});
		}
		if (failure === 'missing' && path.startsWith(`${base}/`)) {
			return new Response(null, { status: 404 });
		}
		if (path === `${base}/static`) {
			return Response.json(
				prepared(
					'static',
					artifact,
					failure === 'incomplete' || failure === 'mixed',
				),
			);
		}
		if (path === `${base}/variable?artifact=${artifact}`) {
			return failure === 'mixed'
				? Response.json(prepared('variable', 'b'.repeat(64), true))
				: new Response(null, { status: 404 });
		}
		const prefix = `${base}/static/${artifact}/`;
		const file = assets.get(path.slice(prefix.length));
		if (!file || !path.startsWith(prefix)) {
			throw new Error(`Unexpected URL: ${url}`);
		}
		return new Response(
			failure === 'corrupt' ? Buffer.alloc(file.length) : file,
		);
	});
	return requests;
}

it('builds the full catalog and rebuilds pinned packages offline', async ({
	onTestFinished,
}) => {
	const root = await mkdtemp(join(tmpdir(), 'fontsource-download-'));
	onTestFinished(() => rm(root, { recursive: true, force: true }));
	vi.stubEnv('XDG_CACHE_HOME', root);
	const out = join(root, 'packages');
	const requests = registry();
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
		const root = await mkdtemp(join(tmpdir(), 'fontsource-download-'));
		try {
			vi.stubEnv('XDG_CACHE_HOME', root);
			registry(failure);
			await expect(
				cli('build', '--all', '--out', join(root, 'out')),
			).rejects.toThrow(message);
			expect(await readdir(root)).toEqual([]);
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	},
);

it('rejects invalid selections and removed options before any request', async () => {
	vi.stubGlobal('fetch', vi.fn());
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
	expect(fetch).not.toHaveBeenCalled();
});
