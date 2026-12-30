import { sha256 } from '@fontsource-utils/formats/content';
import {
	packageManifest,
	publishedPackages,
	packageMetadata as registryMetadata,
} from '@fontsource-utils/registry/testing/publication';
import { beforeEach, expect, it } from 'vitest';

import { KV_KEYS, UPSTREAM_URLS } from '../worker/src/constants.ts';
import { testCatalog } from './fixtures/metadata.ts';
import {
	dispatch,
	jsonSnapshot,
	seedCatalog,
	setupWorkerTest,
	testEnv,
} from './helpers.ts';
import { mockUpstreamResponses } from './network.ts';
import { seedView } from './package-view.ts';

const packageMetadata = {
	schemaVersion: 1,
	id: 'new-math',
	family: 'New Math',
	provider: 'other',
	category: 'serif',
	variable: false,
	weights: [400],
	styles: ['normal'],
	subsets: ['full'],
	defaultSubset: 'full',
};
beforeEach(setupWorkerTest);

it('serves promoted versions and exact outputs independently of catalog membership', async () => {
	mockUpstreamResponses(
		await seedView(
			'new-math',
			'6.0.0',
			false,
			packageManifest,
			packageMetadata,
		),
	);
	const url = '/v1/packages/new-math/static/6.0.0';
	const summary = (await testEnv.FONTS.list({ prefix: 'package-views/' }))
		.objects[0].key;
	const body = await (await testEnv.FONTS.get(summary))?.text();
	if (!body) {
		throw new Error('Missing test summary');
	}
	for (const corrupt of ['', `${body} `]) {
		await testEnv.FONTS.put(summary, corrupt);
		const invalid = await dispatch(url);
		expect(invalid.status).toBe(502);
		expect(invalid.headers.get('X-Fontsource-Package-Error')).toBe('invalid');
	}
	await testEnv.FONTS.put(summary, body);
	const output = await jsonSnapshot(url);
	expect({
		packages: await jsonSnapshot('/v1/packages'),
		output,
	}).toMatchSnapshot();
});

it('returns only the requested family and its promoted scopes', async () => {
	const result = await dispatch('/v1/packages?id=variable-only');
	expect(await result.json()).toEqual({
		'variable-only': { variable: '6.0.1' },
	});
	expect((await jsonSnapshot('/v1/packages?id=missing')).body).toEqual({});
});

it('distinguishes a missing manifest from a malformed descriptor', async () => {
	const url = '/v1/packages/new-math/static/6.0.0';
	const responses = await seedView(
		'new-math',
		'6.0.0',
		false,
		undefined,
		packageMetadata,
	);
	mockUpstreamResponses(responses);
	const missing = await dispatch(url);
	expect(missing.status).toBe(502);
	expect(missing.headers.get('X-Fontsource-Package-Error')).toBe('unavailable');
	mockUpstreamResponses({ [Object.keys(responses)[0]]: Response.json(null) });
	const malformed = await dispatch(url);
	expect(malformed.status).toBe(502);
	expect(malformed.headers.get('X-Fontsource-Package-Error')).toBe('invalid');
});

it('reads explicitly exported historical v6 documents but never falls back from a broken pin', async () => {
	const name = '@fontsource/new-math';
	const version = '6.0.0-rc.1';
	const base = `${UPSTREAM_URLS.jsdelivrNpm}/${name}@${version}`;
	const url = `/v1/packages/new-math/static/${version}`;
	function mock(pin: Record<string, string>) {
		mockUpstreamResponses({
			[`${UPSTREAM_URLS.npmRegistry}/${name}/${version}`]: Response.json({
				name,
				version,
				...pin,
				exports: {
					'./metadata.json': './metadata.json',
					'./manifest.json': './manifest.json',
				},
			}),
			[`${base}/metadata.json`]: Response.json(packageMetadata),
			[`${base}/manifest.json`]: Response.json(packageManifest),
		});
	}
	mock({ fontsource: 'a'.repeat(64) });
	expect((await jsonSnapshot(url)).status).toBe(502);
	mock({});
	expect((await jsonSnapshot(url)).body).toEqual({
		id: 'new-math',
		kind: 'static',
		version,
		metadata: packageMetadata,
		manifest: packageManifest,
	});
});

it('verifies an exact candidate without promoting it', async () => {
	const previous = { 'new-math': { static: '5.2.0' } };
	await testEnv.METADATA.put(
		KV_KEYS.publishedPackages,
		JSON.stringify(previous),
	);

	const metadata = {
		...packageMetadata,
		attribution: 'New Math Authors',
	};
	mockUpstreamResponses(
		await seedView('new-math', '6.0.0-rc.0', false, packageManifest, metadata),
	);
	const response = await dispatch('/v1/packages/new-math/static/6.0.0-rc.0');
	expect(response.status).toBe(200);
	expect(await response.json()).toMatchObject({
		version: '6.0.0-rc.0',
		metadata,
		manifest: packageManifest,
	});
	expect(await testEnv.METADATA.get(KV_KEYS.publishedPackages, 'json')).toEqual(
		previous,
	);
});

it('pins the catalog alongside promoted versions and rejects broken selections', async () => {
	const url = '/v1/packages';
	await testEnv.METADATA.delete(KV_KEYS.publishedPackages);
	expect((await jsonSnapshot(url)).status).toBe(502);
	for (const version of ['latest', '5.3.1', '6.0.0-rc.0']) {
		await testEnv.METADATA.put(
			KV_KEYS.publishedPackages,
			JSON.stringify({ broken: { static: version } }),
		);
		expect((await jsonSnapshot(url)).status).toBe(502);
	}
	await testEnv.METADATA.put(
		KV_KEYS.publishedPackages,
		JSON.stringify(publishedPackages),
	);
	expect((await jsonSnapshot('/v1/fonts')).status).toBe(502);
	const abel = publishedPackages.abel;
	await seedCatalog(
		{ abel: { ...testCatalog.abel, unicodeRange: { math: 'U+2200' } } },
		{ abel },
	);
	expect((await jsonSnapshot('/v1/fonts')).status).toBe(502);
	const body = JSON.stringify({ abel: testCatalog.abel });
	const catalog = sha256(body);
	await testEnv.METADATA.put(
		KV_KEYS.publishedPackages,
		JSON.stringify({ abel }),
		{ metadata: { catalog } },
	);
	const list = '/fontlist?family';
	expect((await jsonSnapshot(list)).status).toBe(502);
	await testEnv.REGISTRY.put(`views/sha256/${catalog}`, `${body} `);
	expect((await jsonSnapshot(list)).status).toBe(502);
	await testEnv.REGISTRY.put(`views/sha256/${catalog}`, body);
	expect((await jsonSnapshot(list)).body).toEqual({ abel: 'Abel' });
	// The same verified R2 object must not authorize a different selection.
	for (const selection of [
		{ abel, recursive: publishedPackages.recursive },
		{ abel: { static: '6.0.1' } },
		{ abel: { static: '6.0.0', variable: '6.0.1' } },
	]) {
		await testEnv.METADATA.put(
			KV_KEYS.publishedPackages,
			JSON.stringify(selection),
			{ metadata: { catalog } },
		);
		for (const path of [list, '/v1/fonts', '/v1/fonts/abel', '/v1/variable']) {
			expect((await jsonSnapshot(path)).status).toBe(502);
		}
	}
});
it.each([
	registryMetadata,
	{ ...packageMetadata, id: 'different' },
	{ ...packageMetadata, family: 'Different' },
	{ ...packageMetadata, weights: [700] },
	{ ...packageMetadata, variable: true },
	{ ...packageMetadata, defaultSubset: 'latin' },
])('rejects inconsistent package metadata %j', async (metadata) => {
	mockUpstreamResponses(
		await seedView('new-math', '6.0.0', false, packageManifest, metadata),
	);
	const response = await dispatch('/v1/packages/new-math/static/6.0.0');
	expect(response.status).toBe(502);
	await response.text();
});
