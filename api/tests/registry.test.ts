import { viewIndexKey } from '@fontsource-utils/formats/registry';
import {
	REGISTRY_PREVIEW_VERSION,
	RegistryAxesSchema,
	RegistryFamiliesSchema,
	RegistryFamilyDetailSchema,
	RegistryFamilySymbolsSchema,
	RegistryLanguagesSchema,
	RegistrySourceCapabilitiesSchema,
	RegistrySubsetSchema,
	RegistrySubsetsSchema,
	RegistryTaxonomySchema,
} from '@fontsource-utils/formats/views';
import { beforeEach, describe, expect, it } from 'vitest';

import { dispatch, jsonSnapshot, setupWorkerTest, testEnv } from './helpers.ts';

const REVISION = '1'.repeat(40);
const SOURCE_SHA256 = '2'.repeat(64);
const PREVIEW_PATH = `/v1/registry/sources/${SOURCE_SHA256}/preview/${REGISTRY_PREVIEW_VERSION}.woff2`;
const PREVIEW_KEY = `sources/sha256/${SOURCE_SHA256}/preview-${REGISTRY_PREVIEW_VERSION}.woff2`;
const SOURCE_BYTES = new TextEncoder().encode('test font');
const FAMILY_SUMMARY = {
	id: 'abel',
	family: 'Abel',
	provider: 'google',
	status: 'active',
	classifications: ['sans-serif'],
	tags: ['sans/humanist'],
	sourceModified: '2026-07-15',
	axes: [],
	license: {
		id: 'OFL-1.1',
		url: 'https://openfontlicense.org',
	},
} as const;
const VIEWS = [
	{
		path: 'families.json',
		route: '/v1/registry/families',
		body: RegistryFamiliesSchema.parse([FAMILY_SUMMARY]),
	},
	{
		path: 'families/abel.json',
		route: '/v1/registry/families/abel',
		body: RegistryFamilyDetailSchema.parse({
			...FAMILY_SUMMARY,
			provenance: {
				type: 'github',
				repository: 'https://github.com/google/fonts',
				revision: REVISION,
			},
			languages: ['en_Latn'],
			primaryLanguage: 'en_Latn',
			primaryScript: 'Latn',
			previewSubset: 'latin',
			sampleText: {
				short: 'All people are born free',
				long: 'All people are born free and equal',
			},
			license: {
				id: 'OFL-1.1',
				url: 'https://openfontlicense.org',
				text: 'Test license',
			},
			previewSource: SOURCE_SHA256,
			symbols: {
				catalogUrl: '/v1/registry/families/abel/symbols',
				inputModes: ['codepoint', 'name-ligature'],
			},
			distribution: {
				static: [{ weight: 400, style: 'normal', source: SOURCE_SHA256 }],
				characters: {
					type: 'subsets',
					defaultSubset: 'latin',
					subsets: [{ id: 'latin', definition: 'latin' }],
				},
			},
			sources: [
				{
					sha256: SOURCE_SHA256,
					filename: 'Abel-Regular.ttf',
					path: 'ofl/abel/Abel-Regular.ttf',
					format: 'ttf',
					size: SOURCE_BYTES.byteLength,
					downloadUrl: `/v1/registry/sources/${SOURCE_SHA256}`,
					previewUrl: PREVIEW_PATH,
					capabilitiesUrl: `/v1/registry/sources/${SOURCE_SHA256}/capabilities`,
					type: 'static',
					fontVersion: 'Version 1.0',
					glyphCount: 2,
					codepointCount: 2,
					weight: 400,
					style: 'normal',
					declaredVariant: { weight: 400, style: 'normal' },
				},
			],
		}),
	},
	{
		path: 'families/abel/symbols.json',
		route: '/v1/registry/families/abel/symbols',
		body: RegistryFamilySymbolsSchema.parse([
			{ name: 'home', codepoint: 0xe88a, categories: ['action', 'symbols'] },
		]),
	},
	{
		path: 'languages.json',
		route: '/v1/registry/languages',
		body: RegistryLanguagesSchema.parse([
			{
				id: 'en_Latn',
				language: 'en',
				script: 'Latn',
				direction: 'ltr',
				name: 'English',
				autonym: 'English',
				sampleText: {
					short: 'All people are born free',
					long: 'All people are born free and equal',
				},
			},
		]),
	},
	{
		path: 'taxonomy.json',
		route: '/v1/registry/taxonomy',
		body: RegistryTaxonomySchema.parse({
			classifications: {
				display: { label: 'Display' },
				handwriting: { label: 'Handwriting' },
				monospace: { label: 'Monospace' },
				'sans-serif': { label: 'Sans Serif' },
				serif: { label: 'Serif' },
				'slab-serif': { label: 'Slab Serif' },
				symbols: { label: 'Symbols' },
			},
			tagGroups: { sans: { label: 'Sans Serif' } },
			tags: { 'sans/humanist': { label: 'Humanist' } },
		}),
	},
	{
		path: 'subsets.json',
		route: '/v1/registry/subsets',
		body: RegistrySubsetsSchema.parse(['latin']),
	},
	{
		path: 'subsets/latin.json',
		route: '/v1/registry/subsets/latin',
		body: RegistrySubsetSchema.parse({
			id: 'latin',
			unicodeRange: 'U+0000-00FF',
		}),
	},
	{
		path: 'axes.json',
		route: '/v1/registry/axes',
		body: RegistryAxesSchema.parse({
			wght: {
				name: 'Weight',
				description: 'Weight axis',
				min: 1,
				max: 1000,
				default: 400,
				precision: 0,
			},
		}),
	},
	{
		path: `sources/${SOURCE_SHA256}/capabilities.json`,
		route: `/v1/registry/sources/${SOURCE_SHA256}/capabilities`,
		body: RegistrySourceCapabilitiesSchema.parse({
			glyphCount: 2,
			codepointCount: 2,
			unicodeRange: 'U+0041-0042',
			features: {
				gsub: ['liga'],
				gpos: [],
			},
			outline: 'glyf',
			colorTables: [],
		}),
	},
] as const;

const putJson = async (key: string, value: unknown): Promise<void> => {
	await testEnv.REGISTRY.put(key, JSON.stringify(value));
};

const seedRegistry = async (): Promise<void> => {
	const prefix = `snapshots/${REVISION}/api`;
	const existing = await testEnv.REGISTRY.list();
	await Promise.all(
		existing.objects.map(({ key }) => testEnv.REGISTRY.delete(key)),
	);
	await Promise.all([
		putJson(`snapshots/${REVISION}/manifest.json`, {
			registryRevision: REVISION,
		}),
		putJson('current.json', {
			schemaVersion: 1,
			registryRevision: REVISION,
		}),
		...VIEWS.map(({ path, body }) => putJson(`${prefix}/${path}`, body)),
		testEnv.REGISTRY.put(PREVIEW_KEY, SOURCE_BYTES, {
			httpMetadata: { contentType: 'font/woff2' },
		}),
		testEnv.REGISTRY.put(`sources/sha256/${SOURCE_SHA256}`, SOURCE_BYTES, {
			httpMetadata: { contentType: 'font/ttf' },
		}),
	]);
};

describe('registry routes', () => {
	beforeEach(async () => {
		await setupWorkerTest();
		await seedRegistry();
	});

	it('serves the current registry views', async () => {
		const responses = await Promise.all(
			VIEWS.map(({ route }) => jsonSnapshot(`https://fontsource.test${route}`)),
		);

		expect(responses.map(({ body }) => body)).toEqual(
			VIEWS.map(({ body }) => body),
		);
		for (const response of responses) {
			expect(response.status).toBe(200);
			expect(response.headers.cacheControl).toBe('public, max-age=300');
			expect(response.headers.etag).toBe('<etag>');
		}
	});

	it('pins every metadata view after the current snapshot changes', async () => {
		const initial = await dispatch(
			'https://fontsource.test/v1/registry/families',
		);
		expect(initial.response.headers.get('X-Robots-Tag')).toBe('noindex');
		expect(initial.response.headers.get('X-Registry-Revision')).toBe(REVISION);
		expect(
			initial.response.headers.get('Access-Control-Expose-Headers'),
		).toContain('X-Registry-Revision');
		await initial.response.text();
		await initial.settle();
		const nextRevision = '3'.repeat(40);
		await putJson('current.json', {
			schemaVersion: 1,
			registryRevision: nextRevision,
		});
		await putJson(`snapshots/${nextRevision}/api/families.json`, []);
		const pointer = await dispatch(
			'https://fontsource.test/v1/registry/revision',
		);
		expect(pointer.response.status).toBe(200);
		expect(pointer.response.headers.get('Cache-Control')).toBe('no-store');
		expect(pointer.response.headers.get('Cloudflare-CDN-Cache-Control')).toBe(
			'no-store',
		);
		expect(await pointer.response.json()).toEqual({ revision: nextRevision });
		await pointer.settle();
		// The source list is projected from the family, not stored separately.
		const { id, family, license, previewSource, sources, symbols } =
			VIEWS[1].body;
		const originals = {
			route: '/v1/registry/families/abel/sources',
			body: { id, family, license, previewSource, sources, symbols },
		};
		for (const { route, body } of [...VIEWS, originals]) {
			const result = await dispatch(
				`https://fontsource.test${route}?revision=${REVISION}`,
			);
			expect(result.response.status).toBe(200);
			expect(result.response.headers.get('X-Registry-Revision')).toBe(REVISION);
			expect(await result.response.json()).toEqual(body);
			await result.settle();
		}
		const current = await dispatch(
			'https://fontsource.test/v1/registry/families',
		);
		expect(current.response.headers.get('X-Registry-Revision')).toBe(
			nextRevision,
		);
		expect(await current.response.json()).toEqual([]);
		await current.settle();
	});

	it('serves indexed views from the selected revision without falling back to stale paths', async () => {
		const { path, route, body } = VIEWS[1];
		const digest = 'a'.repeat(64);
		const key = viewIndexKey(REVISION, path);
		for (const marker of [
			'current.json',
			`snapshots/${REVISION}/manifest.json`,
		]) {
			await testEnv.REGISTRY.put(
				marker,
				JSON.stringify({ schemaVersion: 1, registryRevision: REVISION }),
				{ customMetadata: { views: 'indexed' } },
			);
		}
		await putJson(key, { [path]: digest });
		await putJson(`views/sha256/${digest}`, body);
		await testEnv.REGISTRY.delete(`snapshots/${REVISION}/api/${path}`);
		for (const query of ['', `?revision=${REVISION}`]) {
			const response = await dispatch(
				`https://fontsource.test${route}${query}`,
			);
			expect(response.response.headers.get('X-Registry-Revision')).toBe(
				REVISION,
			);
			expect(await response.response.json()).toEqual(body);
			await response.settle();
		}
		const nextRevision = '3'.repeat(40);
		const nextDigest = 'b'.repeat(64);
		const updated = { ...body, family: 'Updated Abel' };
		await putJson(viewIndexKey(nextRevision, path), { [path]: nextDigest });
		await putJson(`views/sha256/${nextDigest}`, updated);
		await testEnv.REGISTRY.put(
			'current.json',
			JSON.stringify({ schemaVersion: 1, registryRevision: nextRevision }),
			{ customMetadata: { views: 'indexed' } },
		);
		const current = await dispatch(`https://fontsource.test${route}`);
		expect(await current.response.json()).toEqual(updated);
		await current.settle();

		const absent = 'families/absent.json';
		await putJson(viewIndexKey(nextRevision, absent), {});
		await putJson(`snapshots/${nextRevision}/api/${absent}`, body);
		const missing = await dispatch(
			'https://fontsource.test/v1/registry/families/absent',
		);
		expect(missing.response.status).toBe(404);
		await missing.settle();
	});

	it('does not substitute a revision when the pointer is missing', async () => {
		await testEnv.REGISTRY.delete('current.json');
		const pointer = await dispatch(
			'https://fontsource.test/v1/registry/revision',
		);
		expect(pointer.response.status).toBe(502);
		expect(pointer.response.headers.get('Cache-Control')).toBe('no-store');
		await pointer.settle();
	});

	it('rejects invalid and unfinished pinned snapshots without falling back', async () => {
		const unfinishedRevision = '4'.repeat(40);
		await putJson(`snapshots/${unfinishedRevision}/api/families.json`, []);
		for (const [revision, status] of [
			['invalid', 400],
			['5'.repeat(40), 404],
			[unfinishedRevision, 404],
		] as const) {
			const response = await jsonSnapshot(
				`https://fontsource.test/v1/registry/families?revision=${revision}`,
			);
			expect(response.status).toBe(status);
		}
	});

	it('converts pinned hex subsets and revalidates the converted response', async () => {
		const path = `snapshots/${REVISION}/api/subsets/latin.json`;
		await putJson(path, {
			id: 'latin',
			ranges: [['41', '42']],
			slices: [{ id: '1', ranges: [['41', '41']] }],
		});
		const url = `https://fontsource.test/v1/registry/subsets/latin?revision=${REVISION}`;
		const previous = await testEnv.REGISTRY.head(path);
		const { response } = await dispatch(
			new Request(url, {
				headers: { 'If-None-Match': `"css-abcdef", ${previous?.httpEtag}` },
			}),
		);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			id: 'latin',
			unicodeRange: 'U+0041-0042',
			slices: [{ id: '1', unicodeRange: 'U+0041' }],
		});
		const cached = await dispatch(
			new Request(url, {
				headers: {
					'If-None-Match': `"css-abcdef", W/${response.headers.get('ETag')}`,
				},
			}),
		);
		expect(cached.response.status).toBe(304);
	});

	it.each(['languages', `families/abel/sources?revision=${REVISION}`])(
		'revalidates %s with its ETag',
		async (path) => {
			const url = `https://fontsource.test/v1/registry/${path}`;
			const first = await dispatch(url);
			expect(first.response.status).toBe(200);
			await first.response.text();
			await first.settle();
			const etag = first.response.headers.get('ETag');
			expect(etag).toBeTruthy();
			// A pinned 304 must not report the new current revision.
			if (path.includes('?revision=')) {
				await putJson('current.json', {
					schemaVersion: 1,
					registryRevision: '3'.repeat(40),
				});
			}
			const second = await dispatch(
				new Request(url, {
					headers: { 'If-None-Match': etag ?? '' },
				}),
			);
			await second.settle();
			expect(second.response.status).toBe(304);
			expect(second.response.headers.get('X-Registry-Revision')).toBe(REVISION);
			expect(second.response.headers.get('ETag')).toBe(etag);
		},
	);

	it.each([
		{ path: `/v1/registry/sources/${SOURCE_SHA256}`, contentType: 'font/ttf' },
		{
			path: `/v1/registry/sources/${SOURCE_SHA256}/download`,
			contentType: 'font/ttf',
			disposition: `attachment; filename="${SOURCE_SHA256}.ttf"`,
		},
		{ path: PREVIEW_PATH, contentType: 'font/woff2' },
	])(
		'streams immutable $path and supports conditional requests',
		async ({ path, contentType, disposition = null }) => {
			const url = `https://fontsource.test${path}`;
			const first = await dispatch(url);
			const body = new Uint8Array(await first.response.arrayBuffer());
			await first.settle();

			expect(first.response.status).toBe(200);
			expect(body).toEqual(SOURCE_BYTES);
			expect(first.response.headers.get('Content-Type')).toBe(contentType);
			expect(first.response.headers.get('Content-Disposition')).toBe(
				disposition,
			);
			expect(first.response.headers.get('Cache-Control')).toBe(
				'public, max-age=31536000, immutable',
			);

			const second = await dispatch(
				new Request(url, {
					headers: {
						'If-None-Match': first.response.headers.get('ETag') ?? '',
					},
				}),
			);
			await second.settle();

			expect(second.response.status).toBe(304);
			expect(second.response.headers.get('ETag')).toBe(
				first.response.headers.get('ETag'),
			);
		},
	);

	it('serves independently archived preview versions', async () => {
		const secondVersion = new TextEncoder().encode('second preview encoding');
		await testEnv.REGISTRY.put(
			`sources/sha256/${SOURCE_SHA256}/preview-2.woff2`,
			secondVersion,
			{
				httpMetadata: { contentType: 'font/woff2' },
			},
		);
		for (const [version, bytes] of [
			[1, SOURCE_BYTES],
			[2, secondVersion],
		] as const) {
			const result = await dispatch(
				`https://fontsource.test/v1/registry/sources/${SOURCE_SHA256}/preview/${version}.woff2`,
			);
			expect(result.response.status).toBe(200);
			expect(new Uint8Array(await result.response.arrayBuffer())).toEqual(
				bytes,
			);
			await result.settle();
		}
	});

	it('rejects malformed source digests before download', async () => {
		const response = await jsonSnapshot(
			'https://fontsource.test/v1/registry/sources/invalid/download',
		);
		expect(response.status).toBe(400);
		expect(response.body).toMatchObject({
			status: 400,
			error: expect.stringContaining('params.sha256'),
		});
	});

	it('rejects invalid preview filenames', async () => {
		for (const filename of ['0.woff2', '1.ttf', 'preview-1.woff2']) {
			const response = await jsonSnapshot(
				`https://fontsource.test/v1/registry/sources/${SOURCE_SHA256}/preview/${filename}`,
			);
			expect(response.status).toBe(400);
		}
	});

	it('rejects invalid preview metadata', async () => {
		await testEnv.REGISTRY.put(PREVIEW_KEY, SOURCE_BYTES, {
			httpMetadata: { contentType: 'font/ttf' },
		});
		const response = await jsonSnapshot(
			`https://fontsource.test${PREVIEW_PATH}`,
		);
		expect(response.status).toBe(502);
		expect(response.headers.cacheControl).toBe('no-store');
	});

	it('returns not found for unknown registry records', async () => {
		const responses = await Promise.all(
			[
				'/v1/registry/families/unknown',
				'/v1/registry/families/unknown/symbols',
				`/v1/registry/sources/${'8'.repeat(64)}`,
				`/v1/registry/sources/${'8'.repeat(64)}/capabilities`,
				`/v1/registry/sources/${'8'.repeat(64)}/preview/${REGISTRY_PREVIEW_VERSION}.woff2`,
			].map((path) => jsonSnapshot(`https://fontsource.test${path}`)),
		);

		for (const response of responses) {
			expect(response).toMatchObject({
				status: 404,
				body: { status: 404 },
			});
		}
	});
});
