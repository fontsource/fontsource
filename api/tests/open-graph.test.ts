import {
	packageManifest,
	packageMetadata,
} from '@fontsource-utils/registry/testing/publication';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from '../shared/logger.ts';
import { KV_KEYS, UPSTREAM_URLS } from '../worker/src/constants.ts';
import { openGraphMetadata } from '../worker/src/features/open-graph/handler.ts';
import { staticWoff2Bytes, variableWoff2Bytes } from './fixtures/fonts.ts';
import { staticMetadata, testCatalog } from './fixtures/metadata.ts';
import { dispatch, setupWorkerTest, testEnv } from './helpers.ts';
import { mockUpstreamResponses, toResponse } from './network.ts';
import { seedView } from './package-view.ts';

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const REGISTRY_REVISION = '1'.repeat(40);
const SOURCE_SHA256 = '2'.repeat(64);

const seedRegistryFamilies = async (
	families: ReadonlyArray<{ id: string; family: string }>,
): Promise<void> => {
	await testEnv.METADATA.put(
		KV_KEYS.publishedPackages,
		JSON.stringify(
			Object.fromEntries(families.map(({ id }) => [id, { static: '5.0.0' }])),
		),
	);
	const existing = await testEnv.REGISTRY.list();
	await Promise.all(
		existing.objects.map(({ key }) => testEnv.REGISTRY.delete(key)),
	);
	await testEnv.REGISTRY.put(
		'current.json',
		JSON.stringify({
			schemaVersion: 1,
			registryRevision: REGISTRY_REVISION,
		}),
	);
	await Promise.all(
		families.map(({ id, family }) =>
			testEnv.REGISTRY.put(
				`snapshots/${REGISTRY_REVISION}/api/families/${id}.json`,
				JSON.stringify({
					id,
					family,
					provider: 'google',
					status: 'active',
					classifications: ['sans-serif'],
					tags: [],
					sourceModified: '2024-01-01',
					axes: [],
					previewSubset: 'latin',
					sampleText: { short: family },
					license: {
						id: 'OFL-1.1',
						url: 'https://openfontlicense.org',
						text: 'Test license',
					},
					languages: [],
					provenance: { type: 'registry' },
					previewSource: SOURCE_SHA256,
					distribution: {
						static: [
							{
								weight: 400,
								style: 'normal',
								source: SOURCE_SHA256,
							},
						],
						characters: {
							type: 'subsets',
							defaultSubset: 'latin',
							subsets: [{ id: 'latin', definition: 'latin' }],
							slicing: 'japanese-web',
						},
					},
					sources: [
						{
							sha256: SOURCE_SHA256,
							filename: `${id}.ttf`,
							path: `${id}.ttf`,
							format: 'ttf',
							size: 1,
							downloadUrl: `/v1/registry/sources/${SOURCE_SHA256}`,
							capabilitiesUrl: `/v1/registry/sources/${SOURCE_SHA256}/capabilities`,
							fontVersion: null,
							glyphCount: 1,
							codepointCount: 1,
							style: 'normal',
							type: 'static',
							weight: 400,
						},
					],
				}),
			),
		),
	);
};

const readUint32 = (bytes: Uint8Array, offset: number): number =>
	new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(
		offset,
	);

describe('font Open Graph route', () => {
	beforeEach(async () => {
		await setupWorkerTest();
		await seedRegistryFamilies([
			{ id: staticMetadata.id, family: staticMetadata.family },
		]);
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('renders a cacheable 1200×630 PNG with conditional request support', async () => {
		const first = await dispatch('https://fontsource.test/og/fonts/abel');
		const bytes = new Uint8Array(await first.response.arrayBuffer());
		await first.settle();

		expect(first.response.status).toBe(200);
		expect(first.response.headers.get('Content-Type')).toBe('image/png');
		expect(first.response.headers.has('X-Robots-Tag')).toBe(false);
		expect(first.response.headers.get('Cache-Control')).toBe(
			'public, max-age=300',
		);
		expect(first.response.headers.get('Last-Modified')).toBe(
			'Mon, 01 Jan 2024 00:00:00 GMT',
		);
		expect(Array.from(bytes.subarray(0, 8))).toEqual(PNG_SIGNATURE);
		expect(readUint32(bytes, 16)).toBe(1200);
		expect(readUint32(bytes, 20)).toBe(630);

		const etag = first.response.headers.get('ETag');
		expect(etag).toBeTruthy();

		const second = await dispatch(
			new Request('https://fontsource.test/og/fonts/abel', {
				headers: { 'If-None-Match': etag ?? '' },
			}),
		);
		await second.settle();

		expect(second.response.status).toBe(304);
		expect(second.response.headers.get('Cache-Control')).toBe(
			'public, max-age=300',
		);
	});

	it('labels promoted packages independently of a newer registry revision', () => {
		const registry = {
			...packageMetadata,
			family: 'Unreleased',
			sources: [
				{
					...packageMetadata.sources[0],
					type: 'variable' as const,
					axes: [{ tag: 'wght', min: 100, max: 900, default: 400 }],
				},
			],
		};
		const versions = { static: '6.0.0' };
		expect(openGraphMetadata(registry, versions, null)).toMatchObject({
			family: 'new-math',
			weightLabel: undefined,
		});
		const face = packageManifest.faces[0];
		const output = {
			...packageManifest,
			faces: [face, { ...face, weight: 700 }, face],
		};
		expect(openGraphMetadata(registry, versions, output)).toMatchObject({
			family: 'New Math',
			weightLabel: '2 weights',
		});
		const mixed = { ...versions, variable: '5.0.0' };
		expect(openGraphMetadata(registry, mixed, output).weightLabel).toBe(
			'100–900',
		);
		expect(
			openGraphMetadata(
				registry,
				{ ...versions, variable: '6.0.0' },
				output,
				null,
			).weightLabel,
		).toBe('2 weights');
		expect(
			openGraphMetadata(
				registry,
				{ static: '5.0.0', variable: '6.0.1' },
				undefined,
				{
					...packageManifest,
					faces: [
						{
							...face,
							isVariable: true,
							axes: [{ tag: 'wght', min: 200, max: 800, default: 400 }],
						},
					],
				},
			),
		).toMatchObject({ family: 'New Math', weightLabel: '200–800' });
	});

	it('renders a promoted v6 family without a legacy catalog entry or inferred Latin filename', async () => {
		await seedRegistryFamilies([{ id: 'new-math', family: 'New Math' }]);
		await testEnv.METADATA.put(
			KV_KEYS.publishedPackages,
			JSON.stringify({ 'new-math': { static: '6.0.0' } }),
		);
		const base = `${UPSTREAM_URLS.jsdelivrNpm}/@fontsource/new-math@6.0.0`;
		mockUpstreamResponses({
			...(await seedView('new-math', '6.0.0', false, packageManifest)),
			[`${base}/files/new-math-full-400-normal.woff2`]:
				toResponse(staticWoff2Bytes),
		});
		const errors = vi
			.spyOn(logger, 'error')
			.mockImplementation(() => undefined);
		const result = await dispatch('https://fontsource.test/og/fonts/new-math');
		expect(result.response.status).toBe(200);
		await result.response.arrayBuffer();
		await result.settle();
		expect(errors).not.toHaveBeenCalled();
	});

	it('loads the promoted variable package when there is no static sibling', async () => {
		await testEnv.METADATA.put(
			KV_KEYS.publishedPackages,
			JSON.stringify({ abel: { variable: '5.2.0' } }),
		);
		const name = '@fontsource-variable/abel@5.2.0';
		const file = '/files/abel-latin-wght-normal.woff2';
		const font = vi.fn(() => toResponse(variableWoff2Bytes));
		mockUpstreamResponses({
			[`${UPSTREAM_URLS.jsdelivrPackage}/${name}?structure=flat`]:
				Response.json({ files: [{ name: file }] }),
			[`${UPSTREAM_URLS.jsdelivrNpm}/${name}${file}`]: font,
		});
		const result = await dispatch('https://fontsource.test/og/fonts/abel');
		await result.response.arrayBuffer();
		await result.settle();
		expect(result.response.status).toBe(200);
		expect(font).toHaveBeenCalledOnce();
	});

	it('uses the stable fallback when the preview font cannot be loaded', async () => {
		const fontUrl = `${UPSTREAM_URLS.jsdelivrNpm}/@fontsource/abel@5.0.0/files/abel-latin-400-normal.woff2`;
		mockUpstreamResponses({
			[fontUrl]: new Response('missing', { status: 404 }),
		});
		vi.spyOn(logger, 'error').mockImplementation(() => undefined);

		const result = await dispatch('https://fontsource.test/og/fonts/abel');
		const bytes = new Uint8Array(await result.response.arrayBuffer());
		await result.settle();

		expect(result.response.status).toBe(200);
		expect(Array.from(bytes.subarray(0, 8))).toEqual(PNG_SIGNATURE);
	});

	it('uses an available legacy preview when the preferred 400 file is absent', async () => {
		const id = 'fusion-pixel-10px-proportional-jp';
		const metadata = {
			...staticMetadata,
			id,
			family: 'Fusion Pixel 10px Proportional JP',
			lastModified: '2024-01-04',
		};
		await testEnv.METADATA.put(
			KV_KEYS.catalog,
			JSON.stringify({ ...testCatalog, [id]: metadata }),
		);
		await seedRegistryFamilies([
			{ id: staticMetadata.id, family: staticMetadata.family },
			{ id, family: metadata.family },
		]);
		const base = `${UPSTREAM_URLS.jsdelivrNpm}/@fontsource/${id}@5.0.0/files/${id}`;
		mockUpstreamResponses({
			[`${UPSTREAM_URLS.jsdelivrPackage}/@fontsource/${id}@5.0.0?structure=flat`]:
				Response.json({
					files: [{ name: `/files/${id}-latin-700-normal.woff2` }],
				}),
			[`${base}-latin-400-normal.woff2`]: new Response(null, { status: 404 }),
			[`${base}-latin-700-normal.woff2`]: toResponse(staticWoff2Bytes),
		});
		const errorSpy = vi
			.spyOn(logger, 'error')
			.mockImplementation(() => undefined);

		const result = await dispatch(`https://fontsource.test/og/fonts/${id}`);
		const bytes = new Uint8Array(await result.response.arrayBuffer());
		await result.settle();

		expect(result.response.status).toBe(200);
		expect(Array.from(bytes.subarray(0, 8))).toEqual(PNG_SIGNATURE);
		expect(errorSpy).not.toHaveBeenCalled();
	});

	it('isolates concurrent font renders', async () => {
		const firstId = 'concurrent-static';
		const secondId = 'concurrent-variable';
		const metadata = {
			...staticMetadata,
			family: 'Concurrent Preview',
			lastModified: '2024-01-06',
		};
		await testEnv.METADATA.put(
			KV_KEYS.catalog,
			JSON.stringify({
				...testCatalog,
				[firstId]: { ...metadata, id: firstId },
				[secondId]: { ...metadata, id: secondId },
			}),
		);
		await seedRegistryFamilies([
			{ id: firstId, family: metadata.family },
			{ id: secondId, family: metadata.family },
		]);
		const firstUrl = `${UPSTREAM_URLS.jsdelivrNpm}/@fontsource/${firstId}@5.0.0/files/${firstId}-latin-400-normal.woff2`;
		const secondUrl = `${UPSTREAM_URLS.jsdelivrNpm}/@fontsource/${secondId}@5.0.0/files/${secondId}-latin-400-normal.woff2`;
		mockUpstreamResponses({
			...Object.fromEntries(
				[firstId, secondId].map((id) => [
					`${UPSTREAM_URLS.jsdelivrPackage}/@fontsource/${id}@5.0.0?structure=flat`,
					Response.json({
						files: [{ name: `/files/${id}-latin-400-normal.woff2` }],
					}),
				]),
			),
			[firstUrl]: toResponse(staticWoff2Bytes),
			[secondUrl]: toResponse(variableWoff2Bytes),
		});

		const [first, second] = await Promise.all([
			dispatch(`https://fontsource.test/og/fonts/${firstId}`),
			dispatch(`https://fontsource.test/og/fonts/${secondId}`),
		]);
		const [firstBytes, secondBytes] = await Promise.all([
			first.response.arrayBuffer().then((bytes) => new Uint8Array(bytes)),
			second.response.arrayBuffer().then((bytes) => new Uint8Array(bytes)),
		]);
		await Promise.all([first.settle(), second.settle()]);

		expect(first.response.status).toBe(200);
		expect(second.response.status).toBe(200);
		expect(firstBytes).not.toEqual(secondBytes);
	});

	it('returns 404 for an unknown font', async () => {
		const result = await dispatch('https://fontsource.test/og/fonts/missing');
		const body = await result.response.json();
		await result.settle();

		expect(result.response.status).toBe(404);
		expect(result.response.headers.get('Cache-Control')).toBe(
			'public, max-age=60',
		);
		expect(body).toEqual({
			status: 404,
			error: 'Not Found. Font "missing" does not exist.',
		});
	});
});
