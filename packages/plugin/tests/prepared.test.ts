import { hash } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { processorIdentities } from '@fontsource-utils/registry/artifacts';
import { planFamily } from '@fontsource-utils/distribution';
import { frozenSnapshot } from '@fontsource-utils/registry/inputs';
import {
	mockPreparedRegistry,
	recursiveFixture,
} from '@fontsource-utils/registry/testing';
import postcss from 'postcss';
import { expect, it, vi } from 'vitest';

import { prepare } from '../scripts/prepared.ts';
import * as catalog from '../src/catalog.ts';
import fontsource from '../src/postcss.ts';
import { project } from './fixtures.ts';

it('reuses exact registry output, rejects bad bytes and compiles missing or customized faces locally', async () => {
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
	const artifacts = await mockPreparedRegistry(root, source, inputs);
	const files =
		artifacts
			.find((a) => a.kind === 'variable')
			?.files.filter((f) => f.path.endsWith('.woff2')) ?? [];
	expect(files).toHaveLength(2);
	const { families, subsets } = frozenSnapshot(
		'recursive',
		JSON.stringify(inputs),
	);
	const plan: catalog.Plan = {
		...planFamily(families[0], subsets, 'variable').compilation,
		family: families[0].family,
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
	const run = (offline: boolean, weights?: number[]) =>
		postcss([
			fontsource({
				cacheDir,
				offline,
				fonts: { Recursive: { weights, metrics: 'normalize' } },
			}),
		]).process('p{font-family:Recursive}', {
			from: undefined,
			to: join(root, 'site.css'),
		});

	// A missing file must not mask a concurrent integrity failure.
	const registry = globalThis.fetch;
	vi.stubGlobal('fetch', async (req: Request) =>
		req.url.endsWith(files[0].url)
			? new Response(null, { status: 404 })
			: new Response('corrupt'),
	);
	await expect(run(false)).rejects.toThrow('Prepared font integrity mismatch');

	vi.stubGlobal('fetch', registry);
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

	vi.stubGlobal('fetch', async (req: Request) =>
		req.url === `https://api.fontsource.org/v1/registry/sources/${sha256}`
			? new Response(source)
			: new Response(null, { status: 404 }),
	);
	expect((await run(false, [400, 700])).css).toContain('font-weight: 400 700');
	await rm(cacheDir, { recursive: true, force: true });
	expect((await run(false)).css).toBe(css);
});
