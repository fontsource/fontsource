import { newMathArtifact } from '@fontsource-utils/registry/testing/publication';
import { beforeEach, expect, it } from 'vitest';

import { dispatch, jsonSnapshot, setupWorkerTest, testEnv } from './helpers.ts';

const { bytes, manifest } = newMathArtifact();
const { artifact } = manifest;
const base = '/v1/registry/families/new-math/artifacts/static';
const prefix = `prepared/new-math/static/${artifact}`;

beforeEach(setupWorkerTest);

const complete = async () => {
	// All three paths in this fixture intentionally share one blob.
	const { sha256 } = manifest.files[0];
	await testEnv.FONTS.put(`blobs/sha256/${sha256}`, bytes, {
		customMetadata: { sha256 },
	});
	await testEnv.FONTS.put(`${prefix}/manifest.json`, JSON.stringify(manifest));
	await testEnv.FONTS.put(
		'prepared/new-math/current.json',
		JSON.stringify(artifact),
	);
};

it('serves completed assets without npm and pins a selection across pointer changes', async () => {
	await complete();
	const current = await jsonSnapshot(base);
	expect(current.status).toBe(200);
	expect(current.body).toEqual(manifest);
	await testEnv.FONTS.put(
		'prepared/new-math/current.json',
		JSON.stringify('c'.repeat(64)),
	);
	const pinned = await jsonSnapshot(`${base}?artifact=${artifact}`);
	expect(pinned.body).toEqual(manifest);
	expect((await jsonSnapshot(base)).status).toBe(404);
	expect(pinned.headers.cacheControl).toBe(
		'public, max-age=31536000, immutable',
	);
	for (const file of manifest.files) {
		const first = await dispatch(file.url);
		expect(first.status).toBe(200);
		expect(await first.bytes()).toEqual(bytes);
		const conditional = await dispatch(file.url, {
			headers: { 'If-None-Match': first.headers.get('ETag') ?? '' },
		});
		expect(conditional.status).toBe(304);
	}
});

it('switches discovery with the registry and never falls back from an incomplete index', async () => {
	await complete();
	const revision = '2'.repeat(40);
	const hash =
		'1d6d0af6b2ed2124410eb8c6e6126305c14d75b96d5d686ef1685fa5d901c769';
	const key = `snapshots/${revision}/artifacts.json`;
	const options = { customMetadata: { sha256: hash } };
	await testEnv.REGISTRY.put(
		key,
		JSON.stringify({ 'new-math': 'b'.repeat(64) }),
		options,
	);
	expect((await jsonSnapshot(base)).status).toBe(200);
	const pointer = JSON.stringify({
		schemaVersion: 1,
		registryRevision: revision,
	});
	await testEnv.REGISTRY.put('current.json', pointer, {
		customMetadata: { artifacts: hash },
	});
	// A valid-looking but altered index must not be cached or use the legacy fallback.
	expect((await jsonSnapshot(base)).status).toBe(502);
	await testEnv.REGISTRY.put(
		key,
		JSON.stringify({ 'new-math': artifact }),
		options,
	);
	await testEnv.FONTS.delete('prepared/new-math/current.json');
	expect((await jsonSnapshot(base)).body).toEqual(manifest);
	await testEnv.REGISTRY.put('current.json', pointer, {
		customMetadata: { artifacts: 'f'.repeat(64) },
	});
	expect((await jsonSnapshot(base)).status).toBe(502);
	expect((await jsonSnapshot(`${base}?artifact=${artifact}`)).status).toBe(200);
});

it('does not expose orphaned files or accept corrupt completed outputs', async () => {
	await testEnv.FONTS.put(`${prefix}/index.css`, bytes);
	expect((await jsonSnapshot(`${base}/${artifact}/index.css`)).status).toBe(
		404,
	);
	await complete();
	// Size and checksum must each match, even when the other is correct.
	const index = manifest.files.find((file) => file.path === 'index.css');
	expect.assert(index);
	for (const [body, sha256] of [
		[bytes.slice(1), index.sha256],
		[bytes, 'c'.repeat(64)],
	] as const) {
		await testEnv.FONTS.put(`blobs/sha256/${index.sha256}`, body, {
			customMetadata: { sha256 },
		});
		const corrupted = await jsonSnapshot(index.url);
		expect(corrupted.status).toBe(502);
		expect(corrupted.headers.cacheControl).toBe('no-store');
	}
	await testEnv.FONTS.put(
		`${prefix}/manifest.json`,
		JSON.stringify({ ...manifest, id: 'wrong' }),
	);
	expect((await jsonSnapshot(base)).status).toBe(502);
	// Even an internally consistent inventory must belong to this family.
	await testEnv.FONTS.put(
		`${prefix}/manifest.json`,
		JSON.stringify(manifest).replaceAll(
			'new-math-full-400-normal.woff2',
			'wrong-full-400-normal.woff2',
		),
	);
	expect((await jsonSnapshot(base)).status).toBe(502);
});

it('rejects invalid identities and paths', async () => {
	for (const path of [
		`${base}?artifact=no`,
		`${base}/${artifact}/files/not-a-font.ttf`,
		`${base}/${artifact}/files/%2Fsecret.woff2`,
	]) {
		expect((await jsonSnapshot(path)).status).toBe(400);
	}
});
