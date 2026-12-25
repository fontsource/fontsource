import { sha256 } from '@fontsource-utils/registry/content';
import {
	packageManifest,
	publishedPackages,
	packageMetadata as registryMetadata,
} from '@fontsource-utils/registry/testing/publication';
import { beforeEach, expect, it } from 'vitest';

import { KV_KEYS, UPSTREAM_URLS } from '../worker/src/constants.ts';
import { testCatalog } from './fixtures/metadata.ts';
import { dispatch, jsonSnapshot, setupWorkerTest, testEnv } from './helpers.ts';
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
	const url = 'https://fontsource.test/v1/packages/new-math/static/6.0.0';
	const summary = (await testEnv.FONTS.list({ prefix: 'package-views/' }))
		.objects[0].key;
	const body = await (await testEnv.FONTS.get(summary))?.text();
	if (!body) {
		throw new Error('Missing test summary');
	}
	await testEnv.FONTS.put(summary, `${body} `);
	expect((await jsonSnapshot(url)).status).toBe(502);
	await testEnv.FONTS.put(summary, body);
	const output = await jsonSnapshot(url);
	expect({
		packages: await jsonSnapshot('https://fontsource.test/v1/packages'),
		output,
	}).toMatchSnapshot();
});

it('reads explicitly exported historical v6 documents but never falls back from a broken pin', async () => {
	const name = '@fontsource/new-math';
	const version = '6.0.0-rc.1';
	const base = `${UPSTREAM_URLS.jsdelivrNpm}/${name}@${version}`;
	const url = `https://fontsource.test/v1/packages/new-math/static/${version}`;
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
	const { response, settle } = await dispatch(
		'https://fontsource.test/v1/packages/new-math/static/6.0.0-rc.0',
	);
	expect(response.status).toBe(200);
	expect(await response.json()).toMatchObject({
		version: '6.0.0-rc.0',
		metadata,
		manifest: packageManifest,
	});
	await settle();
	expect(await testEnv.METADATA.get(KV_KEYS.publishedPackages, 'json')).toEqual(
		previous,
	);
});

it('pins the catalog alongside promoted versions and rejects broken selections', async () => {
	const url = 'https://fontsource.test/v1/packages';
	await testEnv.METADATA.delete(KV_KEYS.publishedPackages);
	expect((await jsonSnapshot(url)).status).toBe(502);
	for (const version of ['latest', '6.0.0-rc.0']) {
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
	expect((await jsonSnapshot('https://fontsource.test/v1/fonts')).status).toBe(
		502,
	);
	const body = JSON.stringify({ abel: testCatalog.abel });
	const catalog = sha256(body);
	await testEnv.METADATA.put(
		KV_KEYS.publishedPackages,
		JSON.stringify({ abel: publishedPackages.abel }),
		{ metadata: { catalog } },
	);
	const list = 'https://fontsource.test/fontlist?family';
	expect((await jsonSnapshot(list)).status).toBe(502);
	await testEnv.REGISTRY.put(`views/sha256/${catalog}`, `${body} `);
	expect((await jsonSnapshot(list)).status).toBe(502);
	await testEnv.REGISTRY.put(`views/sha256/${catalog}`, body);
	expect((await jsonSnapshot(list)).body).toEqual({ abel: 'Abel' });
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
	const { response, settle } = await dispatch(
		'https://fontsource.test/v1/packages/new-math/static/6.0.0',
	);
	expect(response.status).toBe(502);
	await response.text();
	await settle();
});
