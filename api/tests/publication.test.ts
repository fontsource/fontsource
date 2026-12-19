import { beforeEach, expect, it } from 'vitest';

import { KV_KEYS, UPSTREAM_URLS } from '../worker/src/constants.ts';
import { fetchPublishedPackages } from '../worker/src/features/metadata/refresh.ts';
import {
	packageManifest,
	publishedPackages,
	packageMetadata as registryMetadata,
} from './fixtures/publication.ts';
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

it('serves a cold publication index without racing the catalog writer', async () => {
	await testEnv.METADATA.delete(KV_KEYS.publishedPackages);
	mockUpstreamResponses({
		[UPSTREAM_URLS.publishedPackages]: Response.json(publishedPackages),
	});
	expect(
		(await jsonSnapshot('https://fontsource.test/v1/packages')).body,
	).toEqual(publishedPackages);
	expect(await testEnv.METADATA.get(KV_KEYS.publishedPackages)).toBeNull();
});

it.each(['latest', '6.0.0-rc.0'])(
	'rejects %s as a promotion and retains the previous index',
	async (version) => {
		mockUpstreamResponses({
			[UPSTREAM_URLS.publishedPackages]: Response.json({
				broken: { static: version },
			}),
		});
		await expect(fetchPublishedPackages()).rejects.toThrow();
		expect(
			await testEnv.METADATA.get(KV_KEYS.publishedPackages, 'json'),
		).toEqual(publishedPackages);
	},
);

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
