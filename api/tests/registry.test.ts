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
		route: '/v1/families',
		body: RegistryFamiliesSchema.parse([FAMILY_SUMMARY]),
	},
	{
		path: 'families/abel.json',
		route: '/v1/families/abel',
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
				axisDefaults: { wght: 400 },
				omitExtra: ['static'],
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
		route: '/v1/families/abel/symbols',
		body: RegistryFamilySymbolsSchema.parse([
			{ name: 'home', codepoint: 0xe88a, categories: ['action', 'symbols'] },
		]),
	},
	{
		path: 'languages.json',
		route: '/v1/languages',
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
		route: '/v1/taxonomy',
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
		route: '/v1/subsets',
		body: RegistrySubsetsSchema.parse(['latin']),
	},
	{
		path: 'subsets/latin.json',
		route: '/v1/subsets/latin',
		body: RegistrySubsetSchema.parse({
			id: 'latin',
			unicodeRange: 'U+0000-00FF',
		}),
	},
	{
		path: 'axes.json',
		route: '/v1/axes',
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
		route: `/v1/sources/${SOURCE_SHA256}/capabilities`,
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
		const {
			downloadUrl: _download,
			previewUrl: _preview,
			capabilitiesUrl: _capabilities,
			glyphCount: _glyphs,
			codepointCount: _codepoints,
			...source
		} = VIEWS[1].body.sources[0];
		const { static: faces, characters } = VIEWS[1].body.distribution;
		const expectedFamily = {
			...VIEWS[1].body,
			distribution: { static: faces, characters },
			sources: [
				{
					...source,
					previewUrl: `/v1/sources/${SOURCE_SHA256}/preview/1.woff2`,
				},
			],
			symbols: { inputModes: VIEWS[1].body.symbols?.inputModes },
		};
		for (const { route, body } of VIEWS) {
			const response = await jsonSnapshot(route);
			expect(response.body).toEqual(
				route === '/v1/families/abel' ? expectedFamily : body,
			);
			expect(response.status).toBe(200);
			expect(response.headers.cacheControl).toBe('public, max-age=300');
			expect(response.headers.etag).toBe('<etag>');
		}
	});

	it('keeps previous website and documentation requests working during rollout', async () => {
		for (const { route, body } of VIEWS.filter(({ path }) =>
			['axes.json', 'languages.json', 'subsets.json', 'taxonomy.json'].includes(
				path,
			),
		)) {
			const response = await dispatch(route.replace('/v1/', '/v1/registry/'));
			expect(await response.json()).toEqual(body);
		}
		const family = await dispatch('/v1/registry/families/abel/sources');
		expect(await family.json()).toMatchObject({
			sources: VIEWS[1].body.sources,
			license: VIEWS[1].body.license,
		});
		const download = await dispatch(
			`/v1/registry/sources/${SOURCE_SHA256}/download`,
		);
		expect(download.headers.get('Content-Disposition')).toContain('attachment');
		expect(await download.bytes()).toEqual(SOURCE_BYTES);
	});

	it('pins build inputs after the current snapshot changes', async () => {
		const initial = await dispatch('/v1/registry/families');
		expect(initial.headers.get('X-Robots-Tag')).toBe('noindex');
		expect(initial.headers.get('X-Registry-Revision')).toBe(REVISION);
		expect(initial.headers.get('Access-Control-Expose-Headers')).toContain(
			'X-Registry-Revision',
		);
		await initial.text();
		const nextRevision = '3'.repeat(40);
		await putJson('current.json', {
			schemaVersion: 1,
			registryRevision: nextRevision,
		});
		await putJson(`snapshots/${nextRevision}/api/families.json`, []);
		const pointer = await dispatch('/v1/registry/revision');
		expect(pointer.status).toBe(200);
		expect(pointer.headers.get('Cache-Control')).toBe('no-store');
		expect(pointer.headers.get('Cloudflare-CDN-Cache-Control')).toBe(
			'no-store',
		);
		expect(await pointer.json()).toEqual({ revision: nextRevision });
		for (const { route, body } of VIEWS.filter(({ path }) =>
			['families.json', 'families/abel.json', 'subsets/latin.json'].includes(
				path,
			),
		)) {
			const result = await dispatch(
				`/v1/registry${route.slice(3)}?revision=${REVISION}`,
			);
			expect(result.status).toBe(200);
			expect(result.headers.get('X-Registry-Revision')).toBe(REVISION);
			expect(await result.json()).toEqual(body);
		}
		const publicList = await dispatch(`/v1/families?revision=${REVISION}`);
		expect(publicList.headers.has('X-Registry-Revision')).toBe(false);
		expect(publicList.headers.get('Access-Control-Expose-Headers')).toBe(
			'ETag',
		);
		expect(await publicList.json()).toEqual([]);
		const current = await dispatch('/v1/registry/families');
		expect(current.headers.get('X-Registry-Revision')).toBe(nextRevision);
		expect(await current.json()).toEqual([]);
	});

	it('serves indexed views from the selected revision without falling back to stale paths', async () => {
		const { path, body } = VIEWS[1];
		const route = '/v1/registry/families/abel';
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
			const response = await dispatch(`${route}${query}`);
			expect(response.headers.get('X-Registry-Revision')).toBe(REVISION);
			expect(await response.json()).toEqual(body);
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
		const current = await dispatch(route);
		expect(await current.json()).toEqual(updated);
		const family = await dispatch('/v1/families/abel');
		expect(await family.json()).toMatchObject({ family: 'Updated Abel' });
		const subset = 'subsets/latin.json';
		await putJson(viewIndexKey(nextRevision, subset), {
			[subset]: '9'.repeat(64),
		});
		expect((await dispatch('/v1/subsets/latin')).status).toBe(502);

		const absent = 'families/absent.json';
		await putJson(viewIndexKey(nextRevision, absent), {});
		await putJson(`snapshots/${nextRevision}/api/${absent}`, body);
		const missing = await dispatch('/v1/registry/families/absent');
		expect(missing.status).toBe(404);
	});

	it('does not substitute a revision when the pointer is missing', async () => {
		await testEnv.REGISTRY.delete('current.json');
		const pointer = await dispatch('/v1/registry/revision');
		expect(pointer.status).toBe(502);
		expect(await (await dispatch('/v1/families/abel')).json()).toEqual({
			status: 502,
			error: 'Bad Gateway. Metadata unavailable.',
		});
		expect(pointer.headers.get('Cache-Control')).toBe('no-store');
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
				`/v1/registry/families?revision=${revision}`,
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
		const url = `/v1/registry/subsets/latin?revision=${REVISION}`;
		const previous = await testEnv.REGISTRY.head(path);
		const response = await dispatch(url, {
			headers: { 'If-None-Match': `"css-abcdef", ${previous?.httpEtag}` },
		});
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			id: 'latin',
			unicodeRange: 'U+0041-0042',
			slices: [{ id: '1', unicodeRange: 'U+0041' }],
		});
		const cached = await dispatch(url, {
			headers: {
				'If-None-Match': `"css-abcdef", W/${response.headers.get('ETag')}`,
			},
		});
		expect(cached.status).toBe(304);
	});

	it.each([
		'languages',
		'families/abel',
		`registry/families/abel?revision=${REVISION}`,
	])('revalidates %s with its ETag', async (path) => {
		const url = `/v1/${path}`;
		const first = await dispatch(url);
		expect(first.status).toBe(200);
		await first.text();
		const etag = first.headers.get('ETag');
		expect(etag).toBeTruthy();
		// A pinned 304 must not report the new current revision.
		if (path.includes('?revision=')) {
			await putJson('current.json', {
				schemaVersion: 1,
				registryRevision: '3'.repeat(40),
			});
		}
		const second = await dispatch(url, {
			headers: { 'If-None-Match': etag ?? '' },
		});
		expect(second.status).toBe(304);
		expect(second.headers.get('X-Registry-Revision')).toBe(
			path.startsWith('registry/') ? REVISION : null,
		);
		expect(second.headers.get('ETag')).toBe(etag);
	});

	it.each([
		{ path: `/v1/registry/sources/${SOURCE_SHA256}`, contentType: 'font/ttf' },
		{
			path: `/v1/sources/${SOURCE_SHA256}/download`,
			contentType: 'font/ttf',
			disposition: `attachment; filename="${SOURCE_SHA256}.ttf"`,
		},
		{ path: PREVIEW_PATH, contentType: 'font/woff2' },
		{ path: `/v1/sources/${SOURCE_SHA256}`, contentType: 'font/ttf' },
		{
			path: `/v1/sources/${SOURCE_SHA256}/preview/1.woff2`,
			contentType: 'font/woff2',
		},
	])(
		'streams immutable $path and supports conditional requests',
		async ({ path, contentType, disposition = null }) => {
			const url = path;
			const first = await dispatch(url);
			const body = await first.bytes();

			expect(first.status).toBe(200);
			expect(body).toEqual(SOURCE_BYTES);
			expect(first.headers.get('Content-Type')).toBe(contentType);
			expect(first.headers.get('Content-Disposition')).toBe(disposition);
			expect(first.headers.get('Cache-Control')).toBe(
				'public, max-age=31536000, immutable',
			);

			const second = await dispatch(url, {
				headers: {
					'If-None-Match': first.headers.get('ETag') ?? '',
				},
			});

			expect(second.status).toBe(304);
			expect(second.headers.get('ETag')).toBe(first.headers.get('ETag'));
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
				`/v1/sources/${SOURCE_SHA256}/preview/${version}.woff2`,
			);
			expect(result.status).toBe(200);
			expect(await result.bytes()).toEqual(bytes);
		}
	});

	it('rejects malformed source digests before download', async () => {
		const response = await jsonSnapshot('/v1/sources/invalid/download');
		expect(response.status).toBe(400);
		expect(response.body).toMatchObject({
			status: 400,
			error: expect.stringContaining('params.sha256'),
		});
	});

	it('rejects invalid preview filenames', async () => {
		for (const filename of ['0.woff2', '1.ttf', 'preview-1.woff2']) {
			const response = await jsonSnapshot(
				`/v1/sources/${SOURCE_SHA256}/preview/${filename}`,
			);
			expect(response.status).toBe(400);
		}
	});

	it('rejects invalid preview metadata', async () => {
		await testEnv.REGISTRY.put(PREVIEW_KEY, SOURCE_BYTES, {
			httpMetadata: { contentType: 'font/ttf' },
		});
		const response = await jsonSnapshot(PREVIEW_PATH);
		expect(response.status).toBe(502);
		expect(response.headers.cacheControl).toBe('no-store');
	});

	it('returns not found for unknown registry records', async () => {
		const responses = await Promise.all(
			[
				'/v1/families/unknown',
				'/v1/families/unknown/symbols',
				`/v1/sources/${'8'.repeat(64)}`,
				`/v1/sources/${'8'.repeat(64)}/capabilities`,
				`/v1/sources/${'8'.repeat(64)}/preview/${REGISTRY_PREVIEW_VERSION}.woff2`,
			].map((path) => jsonSnapshot(path)),
		);

		for (const response of responses) {
			expect(response).toMatchObject({
				status: 404,
				body: { status: 404 },
			});
		}
	});
});
