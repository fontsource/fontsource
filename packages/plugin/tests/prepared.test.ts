import { hash } from 'node:crypto';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { preparedArtifactPrefix } from '@fontsource-utils/formats/prepared-artifacts';
import { processorIdentities } from '@fontsource-utils/registry/artifacts';
import { frozenSnapshot } from '@fontsource-utils/registry/inputs';
import {
	mockPreparedRegistry,
	recursiveFixture,
} from '@fontsource-utils/registry/testing';
import { webPlan } from '@fontsource-utils/registry/web-plans';
import { http, server } from '@fontsource-utils/testing/http';
import postcss from 'postcss';
import { expect, it, vi } from 'vitest';

import { prepare } from '../scripts/prepared.ts';
import * as catalog from '../src/catalog.ts';
import fontsource from '../src/postcss.ts';
import { project } from './fixtures.ts';

async function setup(kind: 'static' | 'variable') {
	const { root, cacheDir } = await project();
	const { snapshot, source, sha256 } = recursiveFixture();
	snapshot.families[0].distribution.characters.subsets.push({
		id: 'caps',
		definition: 'caps',
	});
	const inputs = {
		...snapshot,
		subsets: {
			other: { id: 'other', unicodeRange: 'U+0041' },
			...snapshot.subsets,
			caps: { id: 'caps', unicodeRange: 'U+0041-005A' },
		},
	};
	const artifacts = await mockPreparedRegistry(root, {
		source,
		snapshot: inputs,
	});
	const artifact = artifacts.find((a) => a.kind === kind);
	if (!artifact) {
		throw new Error('Missing prepared fixture');
	}
	const files = artifact.files.filter((f) => f.path.endsWith('.woff2'));
	expect(files).toHaveLength(2);
	const { family, subsets } = frozenSnapshot('recursive', inputs);
	const plan: catalog.Plan = {
		...webPlan(family, subsets, kind),
		classifications: [],
		features: [],
		license: 'fixture',
	};
	plan.prepared = await prepare(
		plan,
		(await processorIdentities()).processor,
		join(root, 'inputs'),
		root,
	);
	vi.mocked(catalog.lookup).mockReturnValue(plan);
	const run = (offline: boolean, weights?: number[], subsets?: 'latin'[]) =>
		postcss([
			fontsource({
				cacheDir,
				offline,
				fonts: { Recursive: { weights, subsets, metrics: 'normalize' } },
			}),
		]).process('p{font-family:Recursive}', {
			from: join(root, 'input.css'),
			to: join(root, 'site.css'),
		});

	const directory = join(
		root,
		preparedArtifactPrefix('recursive', kind, artifact.artifact),
	);
	return { root, cacheDir, source, sha256, files, directory, run };
}

it('reuses exact registry output, rejects bad bytes and compiles missing or customized faces locally', async () => {
	const { root, cacheDir, source, sha256, files, run } =
		await setup('variable');
	// A missing file must not mask a concurrent integrity failure.
	server.use(
		...files.map((file, i) =>
			http.get(
				`https://api.fontsource.org${file.url}`,
				() =>
					i === 0
						? new Response(null, { status: 404 })
						: new Response('corrupt'),
				{ once: true },
			),
		),
	);
	await expect(run(false)).rejects.toThrow('Prepared font integrity mismatch');

	const { css } = await run(false);
	expect(css).toContain('ascent-override: 95%');
	const urls = Array.from(
		css.matchAll(/url\((fonts\/.+?\.woff2)\)/g),
		(m) => m[1],
	);
	const digests = await Promise.all(
		urls.map(async (url) => hash('sha256', await readFile(join(root, url)))),
	);
	expect(digests.sort()).toEqual(files.map((f) => f.sha256).sort());
	expect((await run(true)).css).toBe(css);
	await expect(run(true, [400, 700])).rejects.toThrow('offline: false');
	await writeFile(join(cacheDir, 'prepared', files[0].sha256), 'corrupt');
	await expect(run(true)).rejects.toThrow('offline: false');

	server.use(
		http.get(
			`https://api.fontsource.org/v1/registry/sources/${sha256}`,
			() => new Response(source),
		),
		http.get(
			'https://api.fontsource.org/v1/registry/families/*',
			() => new Response(null, { status: 404 }),
		),
	);
	expect((await run(false, [400, 700])).css).toContain('font-weight: 400 700');
	await rm(cacheDir, { recursive: true, force: true });
	expect((await run(false)).css).toBe(css);

	// A previous 404 should not force another network request when the
	// local compiler already produced exactly the pinned WOFF2s.
	server.resetHandlers();
	await rm(join(cacheDir, 'sources'), { recursive: true });
	expect(
		(await run(true, undefined, ['latin'])).css.match(/\.woff2/g),
	).toHaveLength(1);
	expect((await run(false)).css).toBe(css);
});

it.each(['static', 'variable'] as const)(
	'reuses only pinned %s package files in a clean offline checkout',
	async (kind) => {
		const { root, files, directory, run } = await setup(kind);
		server.resetHandlers();
		const scope = kind === 'variable' ? '@fontsource-variable' : '@fontsource';
		const pkg = join(root, 'node_modules', scope, 'recursive');
		await mkdir(join(pkg, 'files'), { recursive: true });
		await writeFile(
			join(pkg, 'package.json'),
			JSON.stringify({ exports: { './files/*': './files/*' } }),
		);
		const latin = files.find((file) => file.path.includes('-latin-'));
		if (!latin) {
			throw new Error('Missing Latin fixture');
		}
		const file = join(pkg, latin.path);
		await writeFile(file, 'wrong version');
		await expect(run(true, undefined, ['latin'])).rejects.toThrow(
			'offline: false',
		);
		await copyFile(join(directory, latin.path), file);
		const local = await run(true, undefined, ['latin']);
		expect(local.css.match(/\.woff2/g)).toHaveLength(1);
		expect(local.css).toContain(latin.sha256.slice(0, 16));
		await rm(pkg, { recursive: true });
		expect((await run(false, undefined, ['latin'])).css).toBe(local.css);
		await expect(run(true)).rejects.toThrow('offline: false');
	},
);
