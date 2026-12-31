import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { KV_KEYS, UPSTREAM_URLS } from '../worker/src/constants.ts';
import { testAxisRegistry, testCatalog } from './fixtures/metadata.ts';
import {
	dispatch,
	jsonSnapshot,
	seedCatalog,
	seedStats,
	setupWorkerTest,
	testEnv,
} from './helpers.ts';
import { mockUpstreamResponses } from './network.ts';
import { latinManifest, seedLatinView, seedView } from './package-view.ts';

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

	it('uses the promoted subset and actual WOFF2 source even when frozen metadata says latin', async () => {
		const font = {
			...testCatalog.abel,
			subsets: ['math'],
			defSubset: 'math',
			unicodeRange: { math: 'U+2200-22FF' },
		};
		await seedCatalog({ abel: font }, { abel: { static: '6.0.0' } });
		const manifest = latinManifest('abel', 'Abel');
		const face = manifest.faces[0];
		face.subset = 'math';
		face.unicodeRange = 'U+2200-22FF';
		face.sources[0].filename = 'abel-symbols.woff2';
		manifest.faces.unshift({
			...face,
			sliceIndex: 7,
			sources: [{ filename: 'abel-symbols-7.woff2', format: 'woff2' }],
		});
		mockUpstreamResponses(await seedView('abel', '6.0.0', false, manifest));
		const { body: list } = await jsonSnapshot('/v1/fonts?subsets=math');
		expect(list).toMatchObject([
			{ id: 'abel', subsets: ['math'], defSubset: 'math' },
		]);
		const { body } = await jsonSnapshot('/v1/fonts/abel');
		expect(body).toMatchObject({
			subsets: ['math'],
			defSubset: 'math',
			unicodeRange: font.unicodeRange,
			packages: { static: '6.0.0' },
		});
		expect(body).toHaveProperty('variants', {
			'400': {
				normal: {
					math: {
						url: {
							woff2:
								'https://cdn.jsdelivr.net/fontsource/fonts/abel@6.0.0/symbols.woff2',
						},
					},
				},
			},
		});
	});

	it('does not advertise a single slice as a complete static variant', async () => {
		const manifest = latinManifest('abel', 'Abel');
		manifest.faces[0].sliceIndex = 7;
		mockUpstreamResponses(await seedView('abel', '6.0.0', false, manifest));
		expect((await jsonSnapshot('/v1/fonts/abel')).body).toHaveProperty(
			'variants',
			{},
		);
	});

	it('omits ambiguous variants when two complete faces share one v1 key', async () => {
		const manifest = latinManifest('abel', 'Abel');
		manifest.faces.push({
			...manifest.faces[0],
			stretch: '75%',
			sources: [{ filename: 'abel-condensed.woff2', format: 'woff2' }],
		});
		mockUpstreamResponses(await seedView('abel', '6.0.0', false, manifest));
		expect((await jsonSnapshot('/v1/fonts/abel')).body).toHaveProperty(
			'variants',
			{},
		);
	});

	it('keeps variable-only families discoverable without inventing static variants', async () => {
		await seedCatalog(
			{
				recursive: {
					...testCatalog.recursive,
					packages: { variable: '6.0.0' },
				},
			},
			{ recursive: { variable: '6.0.0' } },
		);
		expect((await jsonSnapshot('/v1/fonts/recursive')).body).toMatchObject({
			packages: { variable: '6.0.0' },
			variants: {},
		});
	});

	it('uses the same confirmed variable name and axes for list and detail', async () => {
		const axes = { wght: { min: '0', max: '1500', default: '0', step: '1' } };
		await seedCatalog({
			...testCatalog,
			recursive: {
				...testCatalog.recursive,
				variableFamily: 'Released',
				variable: axes,
			},
		});
		await testEnv.METADATA.delete(KV_KEYS.catalog);
		const path = '/v1/variable';
		expect((await jsonSnapshot(path)).body).toMatchObject({
			recursive: { family: 'Released', axes },
		});
		expect((await jsonSnapshot(`${path}/recursive`)).body).toEqual({
			family: 'Released',
			axes,
		});
	});

	it('returns the complete promoted font detail', async () => {
		mockUpstreamResponses(await seedLatinView('abel', 'Abel'));
		expect(await jsonSnapshot('/v1/fonts/abel')).toMatchSnapshot();
	});

	it.each([
		'{',
		'{"versions":[{"version":42}]}',
		'{"versions":[{"version":"invalid"}]}',
	])(
		'does not treat invalid version data as a missing package: %s',
		async (body) => {
			mockUpstreamResponses({
				[`${UPSTREAM_URLS.jsdelivrPackage}/@fontsource/recursive`]:
					new Response(body),
			});
			for (const route of [
				'/v1/version/recursive',
				'/css/recursive@5/index.css',
			]) {
				const response = await dispatch(route);
				expect(response.status).toBe(502);
				expect(await response.json()).toEqual({
					status: 502,
					error: 'Bad Gateway. Invalid package versions.',
				});
			}
		},
	);

	it('reports malformed registry JSON as a gateway failure', async () => {
		await testEnv.REGISTRY.put(
			`snapshots/${'1'.repeat(40)}/api/axes.json`,
			'{',
		);
		const response = await dispatch('/v1/axis-registry');
		expect(response.status).toBe(502);
		expect(await response.json()).toEqual({
			status: 502,
			error: 'Bad Gateway. Registry snapshot view is invalid.',
		});
	});

	const seedAxisRegistry = async (
		registry: typeof expandedAxisRegistry = expandedAxisRegistry,
	) => {
		await testEnv.REGISTRY.put(
			`snapshots/${'1'.repeat(40)}/api/axes.json`,
			JSON.stringify(registry),
		);
	};

	it.each([
		'/fontlist',
		'/v1/variable/recursive',
		'/v1/axis-registry?tag=mono',
		'/v1/version/recursive',
		'/v1/stats/recursive',
	])('matches public metadata response for %s', async (path) => {
		expect(await jsonSnapshot(path)).toMatchSnapshot();
	});

	it.each([404, 503])(
		'does not cache a missing promoted descriptor (%i) as a missing family',
		async (status) => {
			mockUpstreamResponses({
				[`${UPSTREAM_URLS.npmRegistry}/@fontsource/abel/6.0.0`]: new Response(
					null,
					{ status },
				),
			});
			const response = await dispatch('/v1/fonts/abel');
			expect(response.status).toBe(502);
			expect(response.headers.get('Cache-Control')).toBe('no-store');
			await response.text();
		},
	);

	it('never redirects an absent WOFF2 variant', async () => {
		mockUpstreamResponses(await seedLatinView('abel', 'Abel'));
		const absent = await dispatch('/v1/fonts/abel/latin-700-italic.woff2');
		expect(absent.status).toBe(404);
		await absent.text();
	});

	it('keeps API cache headers on conditional metadata responses', async () => {
		mockUpstreamResponses(await seedLatinView('abel', 'Abel'));
		const first = await dispatch('/v1/fonts/abel');
		const etag = first.headers.get('ETag');

		expect(etag).toBeTruthy();
		expect(first.headers.get('Last-Modified')).toBe(
			'Mon, 01 Jan 2024 00:00:00 GMT',
		);

		const second = await dispatch('/v1/fonts/abel', {
			headers: {
				'If-None-Match': etag ?? '',
			},
		});

		expect(second.status).toBe(304);
		expect(second.headers.get('Cache-Control')).toBe('public, max-age=300');
		expect(second.headers.get('CDN-Cache-Control')).toBe(
			'public, max-age=86400',
		);
		expect(second.headers.get('Cloudflare-CDN-Cache-Control')).toBe(
			'public, max-age=10800, stale-while-revalidate=86400, stale-if-error=86400',
		);
	});

	it('accepts cold canonical download requests without redirecting', async () => {
		const response = await dispatch('/v1/download/abel', {
			redirect: 'manual',
		});
		const body = await response.json();

		expect(response.status).toBe(202);
		expect(response.headers.get('Location')).toBeNull();
		expect(response.headers.get('Retry-After')).toBe('3');
		expect(response.headers.get('Cache-Control')).toBe('no-store');
		expect(body).toEqual({ state: 'building', version: '6.0.0' });
	});

	it('resolves saved sets using the exact promoted CSS family, not the current registry name', async () => {
		mockUpstreamResponses({
			...(await seedLatinView('abel', 'Abel')),
			...(await seedLatinView('recursive', 'Recursive', true)),
			...(await seedView('new-math', '6.0.0', false, undefined, {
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
			})),
			...(await seedView('variable-only', '6.0.1', true, undefined, {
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
			})),
		});
		const response = await dispatch('/v1/font-packages', {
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
		});
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(body).toEqual({
			items: [
				{
					id: 'abel',
					packageName: '@fontsource/abel',
					packageVersion: '6.0.0',
					fontFamily: 'Abel',
					versions: { static: '6.0.0' },
				},
				{
					id: 'recursive',
					packageName: '@fontsource-variable/recursive',
					packageVersion: '6.0.0',
					fontFamily: 'Recursive Variable',
					versions: { static: '6.0.0', variable: '6.0.0' },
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
		mockUpstreamResponses(await seedLatinView('recursive', 'Recursive', true));
		const response = await dispatch('/v1/font-packages', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				ids: ['recursive', 'missing'],
				includeRegistry: true,
			}),
		});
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
	});

	it('redirects legacy ZIP aliases to the canonical family download', async () => {
		const response = await dispatch('/v1/fonts/abel/download.zip', {
			redirect: 'manual',
		});

		expect(response.status).toBe(301);
		expect(response.headers.get('Location')).toBe('/v1/download/abel');
		expect(response.headers.get('Cache-Control')).toBe('public, max-age=3600');
		expect(response.headers.get('CDN-Cache-Control')).toBe(
			'public, max-age=3600',
		);
		expect(response.headers.get('Cloudflare-CDN-Cache-Control')).toBe(
			'public, max-age=3600',
		);
	});

	it('redirects legacy font file aliases to the CDN', async () => {
		mockUpstreamResponses(await seedLatinView('abel', 'Abel'));
		const response = await dispatch('/v1/fonts/abel/latin-400-normal.woff2', {
			redirect: 'manual',
		});

		expect(response.status).toBe(301);
		expect(response.headers.get('Location')).toBe(
			'https://cdn.jsdelivr.net/fontsource/fonts/abel@6.0.0/latin-400-normal.woff2',
		);
	});

	it('describes the current deployment and production servers in openapi', async () => {
		const response = await dispatch('/openapi.json');
		const document = await response.json<{
			servers: Array<{ url: string; description: string }>;
		}>();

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
		const response = await dispatch('/openapi.json');
		const document = await response.json<{
			paths: Record<
				string,
				Record<string, { responses: Record<string, unknown> }>
			>;
		}>();

		expect(response.status).toBe(200);
		expect(Object.keys(document.paths).sort()).toEqual([
			'/css/{tag}/{file}',
			'/fontlist',
			'/fonts/{tag}/{file}',
			'/og/fonts/{id}',
			'/v1/axes',
			'/v1/axis-registry',
			'/v1/download/{id}',
			'/v1/families',
			'/v1/families/{id}',
			'/v1/families/{id}/symbols',
			'/v1/font-packages',
			'/v1/fonts',
			'/v1/fonts/{id}',
			'/v1/fonts/{id}/{file}',
			'/v1/languages',
			'/v1/packages',
			'/v1/packages/{id}/{kind}/{version}',
			'/v1/pairings/{id}',
			'/v1/registry/families',
			'/v1/registry/families/{id}',
			'/v1/registry/families/{id}/artifacts/{kind}',
			'/v1/registry/families/{id}/artifacts/{kind}/{artifact}/files/{file}',
			'/v1/registry/families/{id}/artifacts/{kind}/{artifact}/{file}',
			'/v1/registry/revision',
			'/v1/registry/subsets/{id}',
			'/v1/sources/{sha256}',
			'/v1/sources/{sha256}/capabilities',
			'/v1/sources/{sha256}/download',
			'/v1/sources/{sha256}/preview/{file}',
			'/v1/stats',
			'/v1/stats/badge/{metric}',
			'/v1/stats/{id}',
			'/v1/subsets',
			'/v1/subsets/{id}',
			'/v1/taxonomy',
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
		expect(document.paths['/v1/fonts/{id}/{file}']?.get).toMatchObject({
			deprecated: true,
			responses: { '301': expect.any(Object) },
		});
	});

	it('publishes JSON examples matching their schemas and response status', async () => {
		const response = await dispatch('/openapi.json');
		interface Payload {
			content?: {
				'application/json'?: {
					schema: z.core.JSONSchema.JSONSchema;
					example?: unknown;
					examples?: Record<string, { value: unknown }>;
				};
			};
		}
		interface Operation {
			requestBody?: Payload;
			responses: Record<string, Payload>;
		}
		const { paths } = await response.json<{
			paths: Record<string, Record<string, Operation>>;
		}>();

		for (const [path, methods] of Object.entries(paths)) {
			for (const { requestBody, responses } of Object.values(methods)) {
				for (const [status, payload] of Object.entries({
					request: requestBody,
					...responses,
				})) {
					const json = payload?.content?.['application/json'];
					if (!json) {
						continue;
					}
					const values = json.examples
						? Object.values(json.examples).map(({ value }) => value)
						: [json.example];
					const schema = z.fromJSONSchema(json.schema);
					expect(values.length).toBeGreaterThan(0);
					for (const value of values) {
						expect(schema.parse(value), `${path} ${status}`).toEqual(value);
						if (status === 'request' || Number(status) < 400) {
							continue;
						}
						expect(value).toHaveProperty('status', Number(status));
					}
				}
			}
		}
	});

	it('serves docs that load the generated openapi document', async () => {
		const response = await dispatch('/docs');
		const body = await response.text();

		expect(response.status).toBe(200);
		expect(response.headers.get('Content-Type')).toContain('text/html');
		expect(body).toContain('/openapi.json');
	});

	it('redirects API catalog discovery to the canonical publisher catalog', async () => {
		const response = await dispatch('/.well-known/api-catalog', {
			redirect: 'manual',
		});

		expect(response.status).toBe(308);
		expect(response.headers.get('Location')).toBe(
			'https://fontsource.org/.well-known/api-catalog',
		);
		expect(response.headers.get('Link')).toBe(
			'<https://fontsource.org/.well-known/api-catalog>; rel="api-catalog"',
		);
		expect(response.headers.get('Cache-Control')).toBe('public, max-age=3600');
	});

	it('preserves legacy axis filters and values from the registry', async () => {
		const axis = testAxisRegistry.MONO;
		await testEnv.REGISTRY.put(
			`snapshots/${'1'.repeat(40)}/api/axes.json`,
			JSON.stringify({
				CTRS: { ...axis, precision: 0 },
				CRSV: { ...axis, name: 'Cursive' },
				opsz: { ...axis, min: 1 },
			}),
		);
		expect(
			(await jsonSnapshot('/v1/axis-registry?name=On&tag=opsz,ctrs')).body,
		).toEqual({
			CTRS: axis,
			CRSV: { ...axis, name: 'On' },
			opsz: { ...axis, min: 5 },
		});
	});

	it('lists all variable fonts', async () => {
		expect(await jsonSnapshot('/v1/variable')).toMatchSnapshot();
	});

	it('lists all stats', async () => {
		expect(await jsonSnapshot('/v1/stats')).toMatchSnapshot();
	});

	it.each([
		['npm-monthly', 'downloads', '25/month', 'brightgreen'],
		['npm-total', 'downloads', '250', 'brightgreen'],
		['jsdelivr-monthly', 'jsDelivr', '45/month', 'ff5627'],
		['jsdelivr-total', 'jsDelivr', '450', 'ff5627'],
	] as const)(
		'serves the %s stats badge',
		async (metric, label, message, color) => {
			const response = await dispatch(`/v1/stats/badge/${metric}`);
			const body = await response.json();

			expect(response.status).toBe(200);
			expect(body).toEqual({ schemaVersion: 1, label, message, color });
			expect(response.headers.get('Cloudflare-CDN-Cache-Control')).toBe(
				'public, max-age=86400, stale-while-revalidate=86400, stale-if-error=86400',
			);
		},
	);

	it.each([
		['/fontlist rejects unknown query parameters', '/fontlist?unknown'],
		[
			'/fontlist rejects unknown query parameters even with a valid key',
			'/fontlist?unknown&family',
		],
		['/fontlist rejects multiple query parameters', '/fontlist?family&subsets'],
		['/v1/fonts rejects unknown query parameters', '/v1/fonts?unknown=abel'],
		[
			'/v1/fonts rejects unknown query parameters even with a valid filter',
			'/v1/fonts?unknown=abel&id=abel',
		],
	] as const)('%s', async (_label, url) => {
		const response = await dispatch(url);
		const body = await response.json<{ status: number; error: string }>();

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
			const response = await dispatch(`/v1/axis-registry${query}`);
			const body = await response.json();
			expect(response.status).toBe(expectedStatus);
			expect(body).toEqual(expectedBody);
		},
	);

	it.each([
		['applies repeated filters sequentially', '?id=abel&id=recursive', 200, []],
	])('font filters: %s', async (_label, query, expectedStatus, expectedIds) => {
		const response = await dispatch(`/v1/fonts${query}`);
		const body = await response.json<{ id: string }[]>();
		expect(response.status).toBe(expectedStatus);
		expect(body.map((f) => f.id).sort()).toEqual(expectedIds.sort());
	});

	it.each([
		[
			'defaults to type values',
			'',
			200,
			{
				abel: 'google',
				recursive: 'google',
				'new-math': 'google',
				'variable-only': 'google',
			},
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
			const response = await dispatch(`/fontlist${query}`);
			const body = await response.json();
			expect(response.status).toBe(expectedStatus);
			expect(body).toEqual(expectedBody);
		},
	);
});
