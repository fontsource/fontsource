import {
	createExecutionContext,
	createScheduledController,
	waitOnExecutionContext,
} from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KV_KEYS, UPSTREAM_URLS } from '../worker/src/constants.ts';
import { clearMetadataCachesForTest } from '../worker/src/features/metadata/store.ts';
import worker from '../worker/src/index.ts';
import { testAxisRegistry, testCatalog } from './fixtures/metadata.ts';
import { packageManifest } from './fixtures/publication.ts';
import {
	dispatch,
	jsonSnapshot,
	seedStats,
	setupWorkerTest,
	testEnv,
} from './helpers.ts';
import { mockUpstreamResponses } from './network.ts';

const expandedAxisRegistry = {
	MONO: {
		name: 'Monospace',
		description: 'Monospace axis',
		min: 0,
		max: 1,
		default: 0,
		precision: 1,
	},
	OPSZ: {
		name: 'Optical Size',
		description: 'Optical size axis',
		min: 8,
		max: 144,
		default: 14,
		precision: 0,
	},
};

describe('metadata routes', () => {
	beforeEach(async () => {
		await setupWorkerTest();
		await seedStats(testEnv);
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('only advertises published WOFF2 variants, without empty styles or weights', async () => {
		await testEnv.METADATA.put(
			KV_KEYS.catalog,
			JSON.stringify({
				familypack: {
					...testCatalog.familypack,
					weights: [400, 700, 900],
					styles: ['normal', 'italic'],
				},
			}),
		);
		const { status, body } = await jsonSnapshot(
			'https://fontsource.test/v1/fonts/familypack',
		);
		expect(status).toBe(200);
		expect(body).toMatchSnapshot();
	});

	it('keeps a WOFF2-only face in CSS without promising a WOFF pair in v1', async () => {
		mockUpstreamResponses({
			[`${UPSTREAM_URLS.jsdelivrPackage}/@fontsource/abel@5.0.0?structure=flat`]:
				Response.json({
					files: [
						{ name: '/files/abel-latin-400-normal.woff2' },
						{ name: '/files/abel-latin-0400-normal.woff2' },
						{ name: '/files/abel-latin-0400-normal.woff' },
					],
				}),
		});
		const detail = await jsonSnapshot('https://fontsource.test/v1/fonts/abel');
		expect(detail.status).toBe(200);
		expect(detail.body).toHaveProperty('variants', {});
		const { response, settle } = await dispatch(
			'https://fontsource.test/css/abel@5.0.0/index.css',
		);
		const css = await response.text();
		await settle();
		expect(response.status).toBe(200);
		expect(css).toContain('latin-400-normal.woff2');
		expect(css).not.toMatch(/\.woff\b/);
	});

	it('reads promoted axes across v6 bundles instead of a stale combined catalog', async () => {
		await testEnv.METADATA.put(
			KV_KEYS.publishedPackages,
			JSON.stringify({ recursive: { static: '5.0.0', variable: '6.0.1' } }),
		);
		const url = `${UPSTREAM_URLS.jsdelivrNpm}/@fontsource-variable/recursive@6.0.1/manifest.json`;
		const path = 'https://fontsource.test/v1/variable/recursive';
		const weight = { tag: 'wght', min: 300, max: 1000, default: 400 };
		const face = {
			...packageManifest.faces[0],
			isVariable: true,
			weight: '300 1000',
			axes: [weight],
			sources: [
				{ filename: 'recursive-latin-wght-normal.woff2', format: 'woff2' },
			],
		};
		mockUpstreamResponses({
			[url]: Response.json({
				...packageManifest,
				family: 'Released',
				faces: [
					face,
					{
						...face,
						style: 'italic',
						axes: [
							{ ...weight, default: 300 },
							{ tag: 'MONO', min: 0, max: 1, default: 0 },
						],
						sources: [
							{
								filename: 'recursive-latin-full-italic.woff2',
								format: 'woff2',
							},
						],
					},
				],
				entrypoints: { 'index.css': [0], 'full-italic.css': [1] },
			}),
		});
		expect((await jsonSnapshot(path)).body).toEqual({
			family: 'Released',
			axes: {
				wght: { min: '300', max: '1000', default: '400', step: '1' },
				MONO: { min: '0', max: '1', default: '0', step: '0.01' },
			},
		});
		mockUpstreamResponses({ [url]: Response.json(packageManifest) });
		expect((await jsonSnapshot(path)).status).toBe(502);
	});

	it('recovers missing variable axes from the promoted v5 package independently of its static sibling', async () => {
		await testEnv.METADATA.put(
			KV_KEYS.publishedPackages,
			JSON.stringify({
				lineal: { static: '6.0.0', variable: '5.2.2' },
			}),
		);
		const url = `${UPSTREAM_URLS.jsdelivrNpm}/@fontsource-variable/lineal@5.2.2/metadata.json`;
		const path = 'https://fontsource.test/v1/variable/lineal';
		const axes = { wght: { min: '0', max: '1500', default: '0', step: '1' } };
		const pkg = { id: 'lineal', family: 'Lineal', variable: axes };
		mockUpstreamResponses({ [url]: Response.json(pkg) });
		expect((await jsonSnapshot(path)).body).toEqual({ family: 'Lineal', axes });
		for (const variable of [false, {}]) {
			mockUpstreamResponses({ [url]: Response.json({ ...pkg, variable }) });
			expect((await jsonSnapshot(path)).status).toBe(404);
		}
		mockUpstreamResponses({ [url]: new Response(null, { status: 503 }) });
		expect((await jsonSnapshot(path)).status).toBe(502);
		mockUpstreamResponses({
			[url]: Response.json({ id: 'other', family: 'Other', variable: axes }),
		});
		expect((await jsonSnapshot(path)).status).toBe(502);
		mockUpstreamResponses({ [url]: new Response(null, { status: 404 }) });
		expect((await jsonSnapshot(path)).status).toBe(404);
	});

	const seedAxisRegistry = async (
		registry: typeof expandedAxisRegistry = expandedAxisRegistry,
	) => {
		await testEnv.METADATA.put(KV_KEYS.axisRegistry, JSON.stringify(registry));
		clearMetadataCachesForTest();
	};

	it.each([
		'/fontlist',
		'/v1/fonts/abel',
		'/v1/variable/recursive',
		'/v1/axis-registry?tag=mono',
		'/v1/version/recursive',
		'/v1/stats/recursive',
	])('matches public metadata response for %s', async (path) => {
		expect(
			await jsonSnapshot(`https://fontsource.test${path}`),
		).toMatchSnapshot();
	});

	it.each([['6.0.0', '5.0.0'], []])(
		'keeps legacy metadata usable across publication changes: %j',
		async (...versions) => {
			mockUpstreamResponses({
				[`${UPSTREAM_URLS.jsdelivrPackage}/@fontsource/abel`]: Response.json({
					versions: versions.map((version) => ({ version })),
				}),
			});
			const result = await jsonSnapshot(
				'https://fontsource.test/v1/fonts/abel',
			);
			expect(result).toMatchSnapshot();
		},
	);

	it('does not guess URLs when a legacy family only has a v6 static package', async () => {
		mockUpstreamResponses({
			[`${UPSTREAM_URLS.jsdelivrPackage}/@fontsource/abel`]: Response.json({
				versions: [{ version: '6.0.0' }],
			}),
		});
		const { status, body } = await jsonSnapshot(
			'https://fontsource.test/v1/fonts/abel',
		);
		expect(status).toBe(200);
		expect(body).toHaveProperty('variants', {});
	});

	it.each([404, 503])(
		'serves legacy CSS and variants from the exact package tree when the flat list returns %i',
		async (status) => {
			const url = `${UPSTREAM_URLS.jsdelivrPackage}/@fontsource/abel@5.0.0`;
			mockUpstreamResponses({
				[`${url}?structure=flat`]: new Response(null, { status }),
				[url]: Response.json({
					name: '@fontsource/abel',
					version: '5.0.0',
					files: [
						{
							type: 'directory',
							name: 'files',
							files: ['woff', 'woff2'].map((format) => ({
								type: 'file',
								name: `abel-latin-400-normal.${format}`,
							})),
						},
					],
				}),
			});
			const detail = await jsonSnapshot(
				'https://fontsource.test/v1/fonts/abel',
			);
			expect(detail.body).toHaveProperty('variants.400.normal.latin.url.woff2');
			for (const [filename, expected] of [
				['index.css', 200],
				['missing.css', 404],
			] as const) {
				const css = await dispatch(
					`https://fontsource.test/css/abel@5.0.0/${filename}`,
				);
				expect(css.response.status).toBe(expected);
				await css.response.text();
				await css.settle();
			}
		},
	);

	it('never redirects an absent WOFF2 variant or fabricates a file list during an outage', async () => {
		const absent = await dispatch(
			'https://fontsource.test/v1/fonts/abel/latin-700-italic.woff2',
		);
		expect(absent.response.status).toBe(404);
		await absent.response.text();
		await absent.settle();
		mockUpstreamResponses({
			[`${UPSTREAM_URLS.jsdelivrPackage}/@fontsource/abel@5.0.0?structure=flat`]:
				new Response(null, { status: 503 }),
			[`${UPSTREAM_URLS.jsdelivrPackage}/@fontsource/abel@5.0.0`]: new Response(
				null,
				{ status: 503 },
			),
		});
		expect(
			(await jsonSnapshot('https://fontsource.test/v1/fonts/abel')).status,
		).toBe(502);
		mockUpstreamResponses({
			[`${UPSTREAM_URLS.jsdelivrPackage}/@fontsource/abel@5.0.0?structure=flat`]:
				Response.json({ files: [{ name: '/files/abel-bogus.woff2' }] }),
		});
		expect(
			(await jsonSnapshot('https://fontsource.test/v1/fonts/abel')).status,
		).toBe(502);
	});

	it('keeps API cache headers on conditional metadata responses', async () => {
		const first = await dispatch('https://fontsource.test/v1/fonts/abel');
		await first.settle();
		const etag = first.response.headers.get('ETag');

		expect(etag).toBeTruthy();
		expect(first.response.headers.get('Last-Modified')).toBe(
			'Mon, 01 Jan 2024 00:00:00 GMT',
		);

		const second = await dispatch(
			new Request('https://fontsource.test/v1/fonts/abel', {
				headers: {
					'If-None-Match': etag ?? '',
				},
			}),
		);
		await second.settle();

		expect(second.response.status).toBe(304);
		expect(second.response.headers.get('Cache-Control')).toBe(
			'public, max-age=300',
		);
		expect(second.response.headers.get('CDN-Cache-Control')).toBe(
			'public, max-age=86400',
		);
		expect(second.response.headers.get('Cloudflare-CDN-Cache-Control')).toBe(
			'public, max-age=10800, stale-while-revalidate=86400, stale-if-error=86400',
		);
	});

	it('accepts cold canonical download requests without redirecting', async () => {
		const { response, settle } = await dispatch(
			new Request('https://fontsource.test/v1/download/abel', {
				redirect: 'manual',
			}),
		);
		const body = await response.json();
		await settle();

		expect(response.status).toBe(202);
		expect(response.headers.get('Location')).toBeNull();
		expect(response.headers.get('Retry-After')).toBe('3');
		expect(response.headers.get('Cache-Control')).toBe('no-store');
		expect(body).toEqual({ state: 'building', version: '5.0.0' });
	});

	it('resolves saved sets using the exact promoted CSS family, not the current registry name', async () => {
		mockUpstreamResponses({
			[`${UPSTREAM_URLS.jsdelivrNpm}/@fontsource/new-math@6.0.0/metadata.json`]:
				Response.json({
					schemaVersion: 1,
					id: 'new-math',
					family: 'Original Math',
					provider: 'other',
					category: 'serif',
					variable: false,
					weights: [400],
					styles: ['normal'],
					subsets: ['full'],
					defaultSubset: 'full',
				}),
			[`${UPSTREAM_URLS.jsdelivrNpm}/@fontsource-variable/variable-only@6.0.1/metadata.json`]:
				Response.json({
					schemaVersion: 1,
					id: 'variable-only',
					family: 'Variable Only',
					provider: 'other',
					category: 'serif',
					variable: true,
					weights: ['100 900'],
					styles: ['normal'],
					subsets: ['full'],
					defaultSubset: 'full',
				}),
		});
		const { response, settle } = await dispatch(
			new Request('https://fontsource.test/v1/font-packages', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					ids: [
						'abel',
						'recursive',
						'new-math',
						'variable-only',
						'missing',
						'abel',
					],
				}),
			}),
		);
		const body = await response.json();
		await settle();

		expect(response.status).toBe(200);
		expect(body).toEqual({
			items: [
				{
					id: 'abel',
					packageName: '@fontsource/abel',
					packageVersion: '5.0.0',
					fontFamily: 'Abel',
					versions: { static: '5.0.0' },
				},
				{
					id: 'recursive',
					packageName: '@fontsource-variable/recursive',
					packageVersion: '5.0.0',
					fontFamily: 'Recursive Variable',
					versions: { static: '5.0.0', variable: '5.0.0' },
				},
				{
					id: 'new-math',
					packageName: '@fontsource/new-math',
					packageVersion: '6.0.0',
					fontFamily: 'Original Math',
					versions: { static: '6.0.0' },
				},
				{
					id: 'variable-only',
					packageName: '@fontsource-variable/variable-only',
					packageVersion: '6.0.1',
					fontFamily: 'Variable Only Variable',
					versions: { variable: '6.0.1' },
				},
			],
			failedIds: ['missing'],
		});
	});

	it('includes only requested registry summaries when opted in', async () => {
		const { response, settle } = await dispatch(
			new Request('https://fontsource.test/v1/font-packages', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					ids: ['recursive', 'missing'],
					includeRegistry: true,
				}),
			}),
		);
		expect(await response.json()).toMatchObject({
			items: [
				{
					id: 'recursive',
					registry: {
						id: 'recursive',
						family: 'Recursive',
						classifications: ['serif'],
					},
				},
			],
			failedIds: ['missing'],
		});
		await settle();
	});

	it('redirects legacy font download aliases to jsDelivr like the public API', async () => {
		const { response, settle } = await dispatch(
			new Request('https://fontsource.test/v1/fonts/abel/download.zip', {
				redirect: 'manual',
			}),
		);
		await settle();

		expect(response.status).toBe(301);
		expect(response.headers.get('Location')).toBe(
			'https://cdn.jsdelivr.net/fontsource/fonts/abel@5.0.0/download.zip',
		);
		expect(response.headers.get('Cache-Control')).toBe('public, max-age=3600');
		expect(response.headers.get('CDN-Cache-Control')).toBe(
			'public, max-age=3600',
		);
		expect(response.headers.get('Cloudflare-CDN-Cache-Control')).toBe(
			'public, max-age=3600',
		);
	});

	it('redirects legacy font file aliases to the CDN', async () => {
		const { response, settle } = await dispatch(
			new Request(
				'https://fontsource.test/v1/fonts/abel/latin-400-normal.woff2',
				{
					redirect: 'manual',
				},
			),
		);
		await settle();

		expect(response.status).toBe(301);
		expect(response.headers.get('Location')).toBe(
			'https://cdn.jsdelivr.net/fontsource/fonts/abel@5.0.0/latin-400-normal.woff2',
		);
	});

	it('describes the current deployment and production servers in openapi', async () => {
		const { response, settle } = await dispatch(
			'https://fontsource.test/openapi.json',
		);
		const document = (await response.json()) as {
			servers: Array<{ url: string; description: string }>;
		};
		await settle();

		expect(response.status).toBe(200);
		expect(document.servers).toEqual([
			{
				url: '/',
				description: 'Current deployment',
			},
			{
				url: 'https://api.fontsource.org',
				description: 'Production',
			},
		]);
	});

	it('documents every public route in openapi', async () => {
		const { response, settle } = await dispatch(
			'https://fontsource.test/openapi.json',
		);
		const document = (await response.json()) as {
			paths: Record<
				string,
				Record<string, { responses: Record<string, unknown> }>
			>;
		};
		await settle();

		expect(response.status).toBe(200);
		expect(Object.keys(document.paths).sort()).toEqual([
			'/css/{tag}/{file}',
			'/fontlist',
			'/fonts/{tag}/{file}',
			'/og/fonts/{id}',
			'/v1/axis-registry',
			'/v1/download/{id}',
			'/v1/font-packages',
			'/v1/fonts',
			'/v1/fonts/{id}',
			'/v1/fonts/{id}/{file}',
			'/v1/packages',
			'/v1/packages/{id}/{kind}/{version}',
			'/v1/registry/axes',
			'/v1/registry/families',
			'/v1/registry/families/{id}',
			'/v1/registry/families/{id}/artifacts/{kind}',
			'/v1/registry/families/{id}/artifacts/{kind}/{artifact}/files/{file}',
			'/v1/registry/families/{id}/artifacts/{kind}/{artifact}/{file}',
			'/v1/registry/families/{id}/symbols',
			'/v1/registry/languages',
			'/v1/registry/revision',
			'/v1/registry/sources/{sha256}',
			'/v1/registry/sources/{sha256}/capabilities',
			'/v1/registry/sources/{sha256}/preview/{file}',
			'/v1/registry/subsets',
			'/v1/registry/subsets/{id}',
			'/v1/registry/taxonomy',
			'/v1/stats',
			'/v1/stats/badge/{metric}',
			'/v1/stats/{id}',
			'/v1/variable',
			'/v1/variable/{id}',
			'/v1/version/{id}',
		]);
		expect(document.paths['/v1/download/{id}']?.get.responses).toHaveProperty(
			'200',
		);
		expect(document.paths['/v1/download/{id}']?.get.responses).toHaveProperty(
			'304',
		);
		expect(document.paths['/fonts/{tag}/{file}']?.get.responses).toHaveProperty(
			'302',
		);
		expect(document.paths['/v1/fonts']?.get.responses).toHaveProperty('400');
		expect(document.paths['/v1/axis-registry']?.get.responses).toHaveProperty(
			'400',
		);
		expect(
			document.paths['/v1/fonts/{id}/{file}']?.get.responses,
		).toHaveProperty('301');
	});

	it('serves docs that load the generated openapi document', async () => {
		const { response, settle } = await dispatch('https://fontsource.test/docs');
		const body = await response.text();
		await settle();

		expect(response.status).toBe(200);
		expect(response.headers.get('Content-Type')).toContain('text/html');
		expect(body).toContain('/openapi.json');
	});

	it('redirects API catalog discovery to the canonical publisher catalog', async () => {
		const { response, settle } = await dispatch(
			new Request('https://fontsource.test/.well-known/api-catalog', {
				redirect: 'manual',
			}),
		);
		await settle();

		expect(response.status).toBe(308);
		expect(response.headers.get('Location')).toBe(
			'https://fontsource.org/.well-known/api-catalog',
		);
		expect(response.headers.get('Link')).toBe(
			'<https://fontsource.org/.well-known/api-catalog>; rel="api-catalog"',
		);
		expect(response.headers.get('Cache-Control')).toBe('public, max-age=3600');
	});

	it('refreshes axes without replacing catalog updates', async () => {
		await testEnv.METADATA.put(
			KV_KEYS.catalog,
			JSON.stringify({ current: true }),
		);
		await testEnv.METADATA.put(
			KV_KEYS.publishedPackages,
			JSON.stringify({ abel: { static: '5.0.0' } }),
		);
		const ctrl = createScheduledController({
			cron: '0 */3 * * *',
			scheduledTime: new Date('2026-03-22T00:00:00.000Z'),
		});
		const ctx = createExecutionContext();
		await worker.scheduled(ctrl, testEnv, ctx);
		await waitOnExecutionContext(ctx);

		expect(await testEnv.METADATA.get(KV_KEYS.catalog, 'json')).toEqual({
			current: true,
		});
		expect(
			await testEnv.METADATA.get(KV_KEYS.publishedPackages, 'json'),
		).toEqual({ abel: { static: '5.0.0' } });
		expect(
			await testEnv.METADATA.get(KV_KEYS.axisRegistry, 'json'),
		).toMatchSnapshot();
	});

	it('lists all variable fonts', async () => {
		expect(
			await jsonSnapshot('https://fontsource.test/v1/variable'),
		).toMatchSnapshot();
	});

	it('lists all stats', async () => {
		expect(
			await jsonSnapshot('https://fontsource.test/v1/stats'),
		).toMatchSnapshot();
	});

	it.each([
		['npm-monthly', 'downloads', '25/month', 'brightgreen'],
		['npm-total', 'downloads', '250', 'brightgreen'],
		['jsdelivr-monthly', 'jsDelivr', '45/month', 'ff5627'],
		['jsdelivr-total', 'jsDelivr', '450', 'ff5627'],
	] as const)(
		'serves the %s stats badge',
		async (metric, label, message, color) => {
			const { response, settle } = await dispatch(
				`https://fontsource.test/v1/stats/badge/${metric}`,
			);
			const body = await response.json();
			await settle();

			expect(response.status).toBe(200);
			expect(body).toEqual({ schemaVersion: 1, label, message, color });
			expect(response.headers.get('Cloudflare-CDN-Cache-Control')).toBe(
				'public, max-age=86400, stale-while-revalidate=86400, stale-if-error=86400',
			);
		},
	);

	it.each([
		[
			'/fontlist rejects unknown query parameters',
			'https://fontsource.test/fontlist?unknown',
		],
		[
			'/fontlist rejects unknown query parameters even with a valid key',
			'https://fontsource.test/fontlist?unknown&family',
		],
		[
			'/fontlist rejects multiple query parameters',
			'https://fontsource.test/fontlist?family&subsets',
		],
		[
			'/v1/fonts rejects unknown query parameters',
			'https://fontsource.test/v1/fonts?unknown=abel',
		],
		[
			'/v1/fonts rejects unknown query parameters even with a valid filter',
			'https://fontsource.test/v1/fonts?unknown=abel&id=abel',
		],
	] as const)('%s', async (_label, url) => {
		const { response, settle } = await dispatch(url);
		const body = (await response.json()) as { status: number; error: string };
		await settle();

		expect(response.status).toBe(400);
		expect(body.status).toBe(400);
		expect(body.error).toMatch(/^Bad Request\./);
	});

	it.each([
		[
			'returns the full registry when no query is provided',
			'',
			false,
			200,
			testAxisRegistry,
		],
		[
			'rejects invalid query keys',
			'?axis=mono',
			false,
			400,
			{ status: 400, error: 'Bad Request. Invalid query parameter.' },
		],
		[
			'filters by tag',
			'?tag=mono',
			true,
			200,
			{ MONO: expandedAxisRegistry.MONO },
		],
		[
			'filters by name',
			'?name=optical%20size',
			true,
			200,
			{ OPSZ: expandedAxisRegistry.OPSZ },
		],
		[
			'supports repeated query parameters',
			'?tag=mono&tag=opsz',
			true,
			200,
			expandedAxisRegistry,
		],
		[
			'supports comma-separated query values',
			'?tag=mono,opsz',
			true,
			200,
			expandedAxisRegistry,
		],
		[
			'rejects invalid keys when valid filters are present',
			'?axis=mono&tag=opsz',
			true,
			400,
			{ status: 400, error: 'Bad Request. Invalid query parameter.' },
		],
		[
			'preserves legacy query semantics',
			'?tag=mono&name=Optical%20Size',
			true,
			200,
			expandedAxisRegistry,
		],
		[
			'returns 404 when filters do not match',
			'?tag=wdth',
			true,
			404,
			{ status: 404, error: 'Not Found. No matching axis found.' },
		],
	] as const)(
		'axis-registry: %s',
		async (_label, query, needsExpanded, expectedStatus, expectedBody) => {
			if (needsExpanded) {
				await seedAxisRegistry();
			}
			const { response, settle } = await dispatch(
				`https://fontsource.test/v1/axis-registry${query}`,
			);
			const body = await response.json();
			await settle();
			expect(response.status).toBe(expectedStatus);
			expect(body).toEqual(expectedBody);
		},
	);

	it.each([
		['applies repeated filters sequentially', '?id=abel&id=recursive', 200, []],
	])('font filters: %s', async (_label, query, expectedStatus, expectedIds) => {
		const { response, settle } = await dispatch(
			`https://fontsource.test/v1/fonts${query}`,
		);
		const body = (await response.json()) as { id: string }[];
		await settle();
		expect(response.status).toBe(expectedStatus);
		expect(body.map((f) => f.id).sort()).toEqual(expectedIds.sort());
	});

	it.each([
		[
			'defaults to type values',
			'',
			200,
			{ abel: 'google', recursive: 'google', familypack: 'google' },
		],
		[
			'rejects multiple query parameters',
			'?type=google&type=other',
			400,
			{
				status: 400,
				error: 'Bad Request. You can only use one query parameter.',
			},
		],
	] as const)(
		'fontlist: %s',
		async (_label, query, expectedStatus, expectedBody) => {
			const { response, settle } = await dispatch(
				`https://fontsource.test/fontlist${query}`,
			);
			const body = await response.json();
			await settle();
			expect(response.status).toBe(expectedStatus);
			expect(body).toEqual(expectedBody);
		},
	);
});
