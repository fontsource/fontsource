import { PreparedArtifactSchema } from '@fontsource-utils/registry/prepared-artifacts';
import {
	packageManifest,
	packageMetadata,
} from '@fontsource-utils/registry/testing/publication';
import { beforeEach, expect, it } from 'vitest';

import { dispatch, jsonSnapshot, setupWorkerTest, testEnv } from './helpers.ts';

const artifact = 'a'.repeat(64);
const base = '/v1/registry/families/new-math/artifacts/static';
const prefix = `prepared/new-math/static/${artifact}`;
const bytes = new TextEncoder().encode('fixture');
const sha256 = 'b'.repeat(64);
const manifest = PreparedArtifactSchema.parse({
	schemaVersion: 1,
	id: 'new-math',
	kind: 'static',
	artifact,
	profile: 'web-1',
	metadata: packageMetadata,
	manifest: packageManifest,
	files: ['index.css', '400.css', 'files/new-math-full-400-normal.woff2'].map(
		(path) => ({
			path,
			sha256,
			size: bytes.byteLength,
			url: `${base}/${artifact}/${path}`,
		}),
	),
});

beforeEach(setupWorkerTest);

const complete = async () => {
	for (const file of manifest.files) {
		await testEnv.FONTS.put(`${prefix}/${file.path}`, bytes, {
			customMetadata: { sha256 },
		});
	}
	await testEnv.FONTS.put(`${prefix}/manifest.json`, JSON.stringify(manifest));
	await testEnv.FONTS.put(
		'prepared/new-math/current.json',
		JSON.stringify(artifact),
	);
};

it('serves completed assets without npm and pins a selection across pointer changes', async () => {
	await complete();
	const current = await jsonSnapshot(`https://fontsource.test${base}`);
	expect(current.status).toBe(200);
	expect(current.body).toEqual(manifest);
	await testEnv.FONTS.put(
		'prepared/new-math/current.json',
		JSON.stringify('c'.repeat(64)),
	);
	const pinned = await jsonSnapshot(
		`https://fontsource.test${base}?artifact=${artifact}`,
	);
	expect(pinned.body).toEqual(manifest);
	expect((await jsonSnapshot(`https://fontsource.test${base}`)).status).toBe(
		404,
	);
	expect(pinned.headers.cacheControl).toBe(
		'public, max-age=31536000, immutable',
	);
	for (const file of manifest.files) {
		const first = await dispatch(`https://fontsource.test${file.url}`);
		expect(first.response.status).toBe(200);
		expect(new Uint8Array(await first.response.arrayBuffer())).toEqual(bytes);
		await first.settle();
		const conditional = await dispatch(
			new Request(`https://fontsource.test${file.url}`, {
				headers: { 'If-None-Match': first.response.headers.get('ETag') ?? '' },
			}),
		);
		expect(conditional.response.status).toBe(304);
		await conditional.settle();
	}
});

it('switches discovery with the registry and never falls back from an incomplete index', async () => {
	await complete();
	const revision = '2'.repeat(40);
	const hash =
		'1d6d0af6b2ed2124410eb8c6e6126305c14d75b96d5d686ef1685fa5d901c769';
	const key = `snapshots/${revision}/artifacts.json`;
	const url = `https://fontsource.test${base}`;
	const options = { customMetadata: { sha256: hash } };
	await testEnv.REGISTRY.put(
		key,
		JSON.stringify({ 'new-math': sha256 }),
		options,
	);
	expect((await jsonSnapshot(url)).status).toBe(200);
	const pointer = JSON.stringify({
		schemaVersion: 1,
		registryRevision: revision,
	});
	await testEnv.REGISTRY.put('current.json', pointer, {
		customMetadata: { artifacts: hash },
	});
	// A valid-looking but altered index must not be cached or use the legacy fallback.
	expect((await jsonSnapshot(url)).status).toBe(502);
	await testEnv.REGISTRY.put(
		key,
		JSON.stringify({ 'new-math': artifact }),
		options,
	);
	await testEnv.FONTS.delete('prepared/new-math/current.json');
	expect((await jsonSnapshot(url)).body).toEqual(manifest);
	await testEnv.REGISTRY.put('current.json', pointer, {
		customMetadata: { artifacts: 'f'.repeat(64) },
	});
	expect((await jsonSnapshot(url)).status).toBe(502);
	expect((await jsonSnapshot(`${url}?artifact=${artifact}`)).status).toBe(200);
});

it('does not expose orphaned files or accept corrupt completed outputs', async () => {
	await testEnv.FONTS.put(`${prefix}/index.css`, bytes);
	expect(
		(await jsonSnapshot(`https://fontsource.test${base}/${artifact}/index.css`))
			.status,
	).toBe(404);
	await complete();
	await testEnv.FONTS.put(`${prefix}/index.css`, 'corrupted');
	const corrupted = await jsonSnapshot(
		`https://fontsource.test${base}/${artifact}/index.css`,
	);
	expect(corrupted.status).toBe(502);
	expect(corrupted.headers.cacheControl).toBe('no-store');
	await testEnv.FONTS.put(
		`${prefix}/manifest.json`,
		JSON.stringify({ ...manifest, id: 'wrong' }),
	);
	expect((await jsonSnapshot(`https://fontsource.test${base}`)).status).toBe(
		502,
	);
	// Even an internally consistent inventory must belong to this family.
	await testEnv.FONTS.put(
		`${prefix}/manifest.json`,
		JSON.stringify(manifest).replaceAll(
			'new-math-full-400-normal.woff2',
			'wrong-full-400-normal.woff2',
		),
	);
	expect((await jsonSnapshot(`https://fontsource.test${base}`)).status).toBe(
		502,
	);
});

it('rejects invalid identities and paths', async () => {
	for (const path of [
		`${base}?artifact=no`,
		`${base}/${artifact}/files/not-a-font.ttf`,
		`${base}/${artifact}/files/%2Fsecret.woff2`,
	]) {
		expect((await jsonSnapshot(`https://fontsource.test${path}`)).status).toBe(
			400,
		);
	}
});
