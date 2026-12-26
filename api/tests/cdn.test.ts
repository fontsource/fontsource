import type { SourceFontMetadata } from '@fontsource-utils/registry/legacy-catalog';
import type { PackageOutputManifest } from '@fontsource-utils/registry/package-output';
import {
	packageManifest,
	publishedPackages,
} from '@fontsource-utils/registry/testing/publication';
import { zipSync } from 'fflate';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getBuildKey } from '../shared/build.ts';
import { KV_KEYS, UPSTREAM_URLS } from '../worker/src/constants.ts';
import {
	staticTtfBytes,
	staticWoff2Bytes,
	variableWoff2Bytes,
} from './fixtures/fonts.ts';
import { testCatalog } from './fixtures/metadata.ts';
import {
	dispatch,
	installArtifactBuilderMock,
	jsonSnapshot,
	setupWorkerTest,
	testEnv,
	textSnapshot,
} from './helpers.ts';
import { mockUpstreamResponses, network } from './network.ts';
import { seedView } from './package-view.ts';

const slantedMetadata: SourceFontMetadata = {
	id: 'slanted',
	family: 'Slanted',
	subsets: ['latin'],
	weights: [400],
	styles: ['normal'],
	defSubset: 'latin',
	variable: {
		MONO: {
			default: '0',
			min: '0',
			max: '1',
			step: '0.01',
		},
		slnt: {
			default: '0',
			min: '-15',
			max: '0',
			step: '1',
		},
		wght: {
			default: '400',
			min: '300',
			max: '900',
			step: '1',
		},
	},
	lastModified: '2024-01-04',
	version: 'v1',
	category: 'sans-serif',
	license: {
		type: 'OFL-1.1',
		url: 'https://example.com/ofl',
		attribution: 'Example',
	},
	source: 'https://example.com',
	type: 'google',
	unicodeRange: {
		latin: 'U+0000-00FF',
	},
};

describe('cdn routes', () => {
	beforeEach(async () => {
		await setupWorkerTest();
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('pins candidates explicitly without advancing floating selectors or the download pair', async () => {
		const rc = '6.0.0-rc.0';
		const manifest = {
			...packageManifest,
			faces: [
				{
					...packageManifest.faces[0],
					sources: [
						{ filename: 'abel-full-400-normal.woff2', format: 'woff2' },
					],
				},
			],
		};
		mockUpstreamResponses({
			...(await seedView('abel', rc, false, manifest)),
			[`${UPSTREAM_URLS.jsdelivrPackage}/@fontsource/abel`]: Response.json({
				versions: [{ version: '6.0.0' }, { version: rc }, { version: '5.0.0' }],
			}),
		});
		const exact = await textSnapshot(
			`https://fontsource.test/css/abel@${rc}/index.css`,
		);
		const floating = await textSnapshot(
			'https://fontsource.test/css/abel@latest/index.css',
		);
		const download = await jsonSnapshot(
			'https://fontsource.test/v1/download/abel',
		);
		expect(exact.body).toContain(`abel@${rc}/full-400-normal.woff2`);
		expect({
			candidate: exact.body,
			latest: floating.body,
			download: download.body,
		}).toMatchSnapshot();
		await testEnv.FONTS.put(`abel@${rc}/full-400-normal.woff2`, 'candidate');
		expect(
			(
				await textSnapshot(
					`https://fontsource.test/fonts/abel@${rc}/full-400-normal.woff2`,
				)
			).body,
		).toBe('candidate');
		expect(floating.body).toContain('abel@5.0.0/');
		for (const selector of ['6', '6.0']) {
			expect(
				(
					await textSnapshot(
						`https://fontsource.test/css/abel@${selector}/index.css`,
					)
				).status,
			).toBe(404);
		}
		expect(download.body).toMatchObject({ version: '5.0.0' });
	});

	it('renders exact manifest entrypoints without legacy catalog coverage or formats', async () => {
		mockUpstreamResponses({
			...(await seedView('new-math', '6.0.0', false, packageManifest)),
		});
		expect({
			pinned: await textSnapshot(
				'https://fontsource.test/css/new-math@6.0.0/index.css',
			),
			floating: await textSnapshot(
				'https://fontsource.test/css/new-math@latest/400.min.css',
			),
		}).toMatchSnapshot();
		const missing = await dispatch(
			'https://fontsource.test/css/new-math@6.0.0/latin.css',
		);
		expect(missing.response.status).toBe(404);
		await missing.response.text();
		await missing.settle();

		const builder = installArtifactBuilderMock(testEnv);
		builder.buildVersion.mockImplementation(async () => {
			await testEnv.FONTS.put(
				'new-math@6.0.0/full-400-normal.woff2',
				staticWoff2Bytes,
			);
			return { state: 'ready', buildKey: 'build:new-math@6.0.0:static-web' };
		});
		const binary = await dispatch(
			'https://fontsource.test/fonts/new-math@6.0.0/full-400-normal.woff2',
		);
		expect(binary.response.status).toBe(200);
		expect(new Uint8Array(await binary.response.arrayBuffer())).toEqual(
			staticWoff2Bytes,
		);
		await binary.settle();
		expect(builder.buildVersion).toHaveBeenCalledWith(
			expect.objectContaining({ mode: 'static-web' }),
		);
		const absent = await dispatch(
			'https://fontsource.test/fonts/new-math@6.0.0/full-400-normal.woff',
		);
		expect(absent.response.status).toBe(404);
		await absent.response.text();
		await absent.settle();
	});

	it('serves both color sources but only the primary desktop face', async () => {
		const manifest = structuredClone(packageManifest);
		const sources = manifest.faces[0].sources;
		sources[0].tech = 'color-COLRv1';
		sources.push({
			filename: 'new-math-full-400-normal-svg.woff2',
			format: 'woff2',
			tech: 'color-SVG',
		});
		mockUpstreamResponses(await seedView('new-math', '6.0.0', false, manifest));
		const css = await textSnapshot(
			'https://fontsource.test/css/new-math@6.0.0/index.css',
		);
		const base = 'new-math@6.0.0/full-400-normal';
		const cdn = `${UPSTREAM_URLS.publicCdn}/fonts/${base}`;
		expect(css.body).toContain(
			`src: url(${cdn}.woff2) format(woff2) tech(color-COLRv1), url(${cdn}-svg.woff2) format(woff2) tech(color-SVG);`,
		);

		const file = `${base}-svg`;
		await testEnv.FONTS.put(`${file}.woff2`, staticWoff2Bytes);
		const url = `https://fontsource.test/fonts/${file}`;
		expect((await textSnapshot(`${url}.woff2`)).status).toBe(200);
		expect((await textSnapshot(`${url}.ttf`)).status).toBe(404);
	});

	it('preserves the published variable index and numbered slices', async () => {
		const manifest: PackageOutputManifest = {
			schemaVersion: 1,
			family: 'New Variable',
			sourceModified: '2026-01-01',
			faces: [7, 12].map((sliceIndex) => ({
				subset: 'japanese',
				weight: '300 700',
				style: 'oblique -12.5deg 0deg',
				isVariable: true,
				axisKey: 'wght',
				sliceIndex,
				unicodeRange: sliceIndex === 7 ? 'U+41' : 'U+42',
				sources: [
					{
						filename: `new-variable-japanese-wght-normal-${sliceIndex}.woff2`,
						format: 'woff2',
					},
				],
			})),
			entrypoints: { 'wght.css': [0, 1], 'index.css': [1, 0] },
		};
		const slicesOnly = structuredClone(manifest);
		// The standalone subset remains directly addressable, not bundled twice.
		manifest.faces.push({
			...manifest.faces[0],
			sliceIndex: 0,
			unicodeRange: 'U+41-42',
			sources: [
				{
					filename: 'new-variable-japanese-wght-normal.woff2',
					format: 'woff2',
				},
			],
		});
		mockUpstreamResponses({
			...(await seedView('new-variable', '6.0.0', true, manifest)),
			...(await seedView('new-variable', '6.0.0-rc.0', true, slicesOnly)),
		});
		expect(
			await textSnapshot(
				'https://fontsource.test/css/new-variable:vf@6.0.0/index.css',
			),
		).toMatchSnapshot();
		await testEnv.METADATA.put(
			KV_KEYS.publishedPackages,
			JSON.stringify({
				'new-variable': { variable: '6.0.0' },
			}),
		);
		const builder = installArtifactBuilderMock(testEnv);
		const base =
			'https://fontsource.test/fonts/new-variable:vf@latest/japanese-wght-normal';
		expect((await textSnapshot(`${base}-8.woff2`)).status).toBe(404);
		expect(
			(await textSnapshot(`${base.replace('@latest', '@6.0.0-rc.0')}.woff2`))
				.status,
		).toBe(404);
		expect(builder.buildVersion).not.toHaveBeenCalled();
		const key = 'new-variable@6.0.0/variable/japanese-wght-normal';
		builder.buildVersion.mockImplementation(async () => {
			await testEnv.FONTS.put(`${key}.woff2`, variableWoff2Bytes);
			await testEnv.FONTS.put(`${key}-7.woff2`, staticWoff2Bytes);
			return { state: 'ready', buildKey: 'build:new-variable@6.0.0:variable' };
		});
		for (const [suffix, bytes] of [
			['', variableWoff2Bytes],
			['-7', staticWoff2Bytes],
		] as const) {
			await testEnv.FONTS.delete(`${key}${suffix}.woff2`);
			builder.buildVersion.mockClear();
			const { response, settle } = await dispatch(`${base}${suffix}.woff2`);
			expect(response.status).toBe(200);
			expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
			await settle();
			expect(builder.buildVersion).toHaveBeenCalledExactlyOnceWith({
				mode: 'variable',
				tag: { id: 'new-variable', version: '6.0.0' },
			});
		}
	});

	it.each([
		['missing', null],
		[
			'bad digest',
			{ manifest: { ...packageManifest, sourceModified: '2024-01-01' } },
		],
		['wrong profile', { profile: 'web-2' }],
		['wrong artifact', { artifact: 'a'.repeat(64) }],
		['wrong kind', { kind: 'variable' }],
		['wrong family', { id: 'abel' }],
	] as const)(
		'fails closed for %s instead of inventing legacy CSS',
		async (_, patch) => {
			mockUpstreamResponses(
				await seedView('new-math', '6.0.0', false, packageManifest),
			);
			const key = (await testEnv.FONTS.list({ prefix: 'prepared/new-math/' }))
				.objects[0].key;
			const object = await testEnv.FONTS.get(key);
			if (!object) {
				throw new Error('Missing test manifest');
			}
			if (patch) {
				await testEnv.FONTS.put(
					key,
					JSON.stringify({ ...(await object.json<object>()), ...patch }),
				);
			} else {
				await testEnv.FONTS.delete(key);
			}
			const result = await dispatch(
				'https://fontsource.test/css/new-math@6.0.0/index.css',
			);
			expect(result.response.status).toBe(502);
			await result.response.text();
			await result.settle();
		},
	);
	it.each([
		[
			'static',
			'recursive@latest/latin-400-normal.woff2',
			'recursive@5.0.0/latin-400-normal.woff2',
			'@fontsource-variable/recursive',
			staticWoff2Bytes,
		],
		[
			'variable',
			'recursive:vf@latest/latin-full-normal.woff2',
			'recursive@5.0.0/variable/latin-full-normal.woff2',
			'@fontsource/recursive',
			variableWoff2Bytes,
		],
	] as const)(
		'resolves floating %s assets without querying the other package',
		async (_kind, path, key, unusedPackage, bytes) => {
			const unusedLookup = vi.fn(() => HttpResponse.error());
			network.use(
				http.get(
					`${UPSTREAM_URLS.jsdelivrPackage}/${unusedPackage}`,
					unusedLookup,
				),
			);
			await testEnv.FONTS.put(key, bytes);
			const result = await dispatch(`https://fontsource.test/fonts/${path}`);
			expect(result.response.status).toBe(200);
			expect(new Uint8Array(await result.response.arrayBuffer())).toEqual(
				bytes,
			);
			await result.settle();
			expect(unusedLookup).not.toHaveBeenCalled();
		},
	);

	it('serves 304 responses for If-Modified-Since through R2 preconditions', async () => {
		const url =
			'https://fontsource.test/fonts/abel@5.0.0/latin-400-normal.woff2';
		await testEnv.FONTS.put(
			'abel@5.0.0/latin-400-normal.woff2',
			staticWoff2Bytes,
		);

		const warm = await dispatch(url);
		await warm.response.arrayBuffer();
		await warm.settle();

		const lastModified = warm.response.headers.get('Last-Modified');
		expect(lastModified).toBeTruthy();

		const notModified = await dispatch(
			new Request(url, {
				headers: {
					'If-Modified-Since': lastModified ?? '',
				},
			}),
		);
		await notModified.settle();

		expect(notModified.response.status).toBe(304);
		expect(notModified.response.headers.get('Last-Modified')).toBe(
			lastModified,
		);
		expect(notModified.response.headers.get('ETag')).toBeTruthy();
	});

	it('skips upstream version resolution for pinned assets', async () => {
		const lookup = vi.fn(() => HttpResponse.error());
		network.use(http.get(`${UPSTREAM_URLS.jsdelivrPackage}/*`, lookup));
		await testEnv.FONTS.put(
			'abel@5.0.0/latin-400-normal.woff2',
			staticWoff2Bytes,
		);
		const result = await dispatch(
			'https://fontsource.test/fonts/abel@5.0.0/latin-400-normal.woff2',
		);
		expect(result.response.status).toBe(200);
		expect(new Uint8Array(await result.response.arrayBuffer())).toEqual(
			staticWoff2Bytes,
		);
		await result.settle();
		expect(lookup).not.toHaveBeenCalled();
	});

	describe('public asset outputs', () => {
		beforeEach(async () => {
			await testEnv.FONTS.put(
				'abel@5.0.0/latin-400-normal.woff2',
				staticWoff2Bytes,
			);
			await testEnv.FONTS.put(
				'recursive@5.0.0/variable/latin-full-normal.woff2',
				variableWoff2Bytes,
			);
			await testEnv.FONTS.put(
				'downloads/recursive/static-5.0.0/variable-5.0.0.zip',
				zipSync({
					'static/recursive-latin-400-normal.woff2': staticWoff2Bytes,
					'static/recursive-latin-400-normal.woff': new Uint8Array([1]),
					'static/recursive-latin-400-normal.ttf': new Uint8Array([2]),
					'variable/recursive-latin-mono-normal.woff2': variableWoff2Bytes,
					'variable/recursive-latin-full-normal.woff2': variableWoff2Bytes,
					LICENSE: new TextEncoder().encode('Example License'),
				}),
			);
			await testEnv.FONTS.put(
				'downloads/abel/static-5.0.0/variable-none.zip',
				zipSync({
					'static/abel-latin-400-normal.woff2': staticWoff2Bytes,
					'static/abel-latin-400-normal.woff': new Uint8Array([1]),
					'static/abel-latin-400-normal.ttf': new Uint8Array([2]),
					LICENSE: new TextEncoder().encode('Example License'),
				}),
			);
		});

		it('generates correct CSS output', async () => {
			expect(
				await textSnapshot('https://fontsource.test/css/abel@latest/index.css'),
			).toMatchSnapshot();
		});

		it('keeps v5 weight imports separate from numbered slices with the same name', async () => {
			await testEnv.METADATA.put(
				KV_KEYS.catalog,
				JSON.stringify({
					abel: {
						...testCatalog.abel,
						weights: [100, 400],
						unicodeRange: { '[100]': 'U+3000', latin: 'U+0041' },
					},
				}),
			);
			mockUpstreamResponses({
				[`${UPSTREAM_URLS.jsdelivrPackage}/@fontsource/abel@5.0.0?structure=flat`]:
					Response.json({
						files: ['100-100', '100-400', 'latin-100'].map((stem) => ({
							name: `/files/abel-${stem}-normal.woff2`,
						})),
					}),
			});
			const css = await textSnapshot(
				'https://fontsource.test/css/abel@5.0.0/100.css',
			);
			expect(css.status).toBe(200);
			expect(css.body.match(/@font-face/g)).toHaveLength(2);
			expect(css.body).toContain('100-100-normal.woff2');
			expect(css.body).toContain('latin-100-normal.woff2');
			expect(css.body).not.toContain('100-400-normal.woff2');
		});

		it('preserves both styles at pinned legacy subset URLs', async () => {
			await testEnv.METADATA.put(
				KV_KEYS.catalog,
				JSON.stringify({
					...testCatalog,
					familypack: {
						...testCatalog.familypack,
						styles: ['normal', 'italic'],
					},
				}),
			);
			const { response, settle } = await dispatch(
				'https://fontsource.test/css/familypack@5.0.0/latin.css',
			);
			const css = await response.text();
			await settle();
			expect(response.status).toBe(200);
			expect(css).toContain('latin-400-normal.woff2');
			expect(css).toContain('latin-400-italic.woff2');
			expect(css).not.toContain('latin-700-italic');
			expect(css).not.toContain('latin-ext');
		});

		it('serves minified CSS aliases', async () => {
			await testEnv.METADATA.put(
				KV_KEYS.publishedPackages,
				JSON.stringify({ familypack: { static: '5.0.0' } }),
			);
			const { response, settle } = await dispatch(
				'https://fontsource.test/css/familypack@5/latin.min.css',
			);
			const css = await response.text();
			await settle();

			expect(response.status).toBe(200);
			expect(css).not.toContain('\n');
			expect(css).not.toContain('/*');
			expect(css.match(/@font-face{/g)).toHaveLength(2);
			expect(css).toMatchSnapshot();
		});

		it('generates variable CSS output', async () => {
			const { response, settle } = await dispatch(
				'https://fontsource.test/css/recursive:vf@latest/index.css',
			);
			const css = await response.text();
			await settle();

			expect(response.status).toBe(200);
			expect(response.headers.get('Content-Type')).toBe(
				'text/css; charset=utf-8',
			);
			expect(css).toMatchSnapshot();
		});

		it.each([
			['playwrite-ar', '5.3.1', 'fallback-wght-normal.woff2'],
			['dinish', '5.2.1', 'latin-wght-normal.woff2'],
		])(
			'serves the shipped v5 root and its cold binary for %s',
			async (id, version, file) => {
				const wght = { min: '100', max: '400', default: '400', step: '1' };
				const variable =
					id === 'dinish'
						? {
								wght,
								wdth: { min: '75', max: '125', default: '100', step: '1' },
							}
						: { wght };
				await testEnv.METADATA.put(
					KV_KEYS.catalog,
					JSON.stringify({
						[id]: {
							...testCatalog.abel,
							id,
							variable,
							unicodeRange: id === 'dinish' ? {} : { latin: 'U+0000-00FF' },
						},
					}),
				);
				mockUpstreamResponses({
					[`${UPSTREAM_URLS.jsdelivrPackage}/@fontsource-variable/${id}@${version}?structure=flat`]:
						Response.json({ files: [{ name: `/files/${id}-${file}` }] }),
				});
				const tag = `${id}:vf@${version}`;
				const css = await textSnapshot(
					`https://fontsource.test/css/${tag}/index.css`,
				);
				expect(css.status).toBe(200);
				expect(css.body).toContain(`/fonts/${tag}/${file}`);
				expect(css.body.match(/@font-face/g)).toHaveLength(1);
				expect(css.body).not.toContain('unicode-range:');
				const builder = installArtifactBuilderMock(testEnv);
				builder.buildVersion.mockImplementation(async () => {
					await testEnv.FONTS.put(
						`${id}@${version}/variable/${file}`,
						variableWoff2Bytes,
					);
					return {
						state: 'ready',
						buildKey: `build:${id}@${version}:variable`,
					};
				});
				const asset = await dispatch(
					`https://fontsource.test/fonts/${tag}/${file}`,
				);
				expect(asset.response.status).toBe(200);
				expect(new Uint8Array(await asset.response.arrayBuffer())).toEqual(
					variableWoff2Bytes,
				);
				await asset.settle();
				const absent = await textSnapshot(
					`https://fontsource.test/fonts/${tag}/fallback-wght-italic.woff2`,
				);
				expect(absent.status).toBe(404);
				expect(builder.buildVersion).toHaveBeenCalledTimes(1);
			},
		);

		it('recovers missing v5 axes from the requested variable version, not the current sibling', async () => {
			const lineal = { ...testCatalog.abel, id: 'lineal', family: 'Lineal' };
			await testEnv.METADATA.put(KV_KEYS.catalog, JSON.stringify({ lineal }));
			const name = '@fontsource-variable/lineal@5.2.2';
			const file = 'latin-wght-normal.woff2';
			mockUpstreamResponses({
				[`${UPSTREAM_URLS.jsdelivrNpm}/${name}/metadata.json`]: Response.json({
					...lineal,
					variable: {
						wght: { min: '0', max: '1500', default: '0', step: '1' },
					},
				}),
				[`${UPSTREAM_URLS.jsdelivrPackage}/${name}?structure=flat`]:
					Response.json({
						files: [{ name: `/files/lineal-${file}` }],
					}),
			});
			const css = await textSnapshot(
				'https://fontsource.test/css/lineal:vf@5.2.2/index.css',
			);
			expect(css.status).toBe(200);
			expect(css.body).toContain('font-weight: 1 1000;');
			expect(css.body).toContain(`lineal:vf@5.2.2/${file}`);
		});

		it('serves published CSS filenames for custom variable axes', async () => {
			await testEnv.METADATA.put(
				KV_KEYS.catalog,
				JSON.stringify({
					...testCatalog,
					slanted: slantedMetadata,
				}),
			);

			const { response, settle } = await dispatch(
				'https://fontsource.test/css/slanted:vf@5.0.0/index.css',
			);
			const css = await response.text();
			await settle();

			expect(response.status).toBe(200);
			expect(css).toContain('font-style: oblique 0deg 15deg;');
			expect(css).toContain('slanted:vf@5.0.0/latin-full-normal.woff2');
			expect(css).not.toContain('oblique%200deg%2015deg');

			for (const filename of ['mono.css', 'MONO.css']) {
				const customAxis = await dispatch(
					`https://fontsource.test/css/slanted:vf@5.0.0/${filename}`,
				);
				const customAxisCss = await customAxis.response.text();
				await customAxis.settle();
				expect(customAxis.response.status).toBe(200);
				expect(customAxisCss).toContain(
					'slanted:vf@5.0.0/latin-mono-normal.woff2',
				);
			}
		});

		it('serves static font assets with immutable caching', async () => {
			const url =
				'https://fontsource.test/fonts/abel@5.0.0/latin-400-normal.woff2';

			const cold = await dispatch(url);
			const coldBytes = await cold.response.arrayBuffer();
			await cold.settle();
			expect(cold.response.status).toBe(200);
			expect(coldBytes.byteLength).toBe(staticWoff2Bytes.byteLength);
			expect(cold.response.headers.get('Content-Type')).toBe('font/woff2');
			expect(cold.response.headers.get('Cache-Control')).toBe(
				'public, max-age=31536000, immutable',
			);
			expect(cold.response.headers.get('CDN-Cache-Control')).toBe(
				'public, max-age=31536000, immutable',
			);
			expect(cold.response.headers.get('Cloudflare-CDN-Cache-Control')).toBe(
				'public, max-age=31536000, immutable',
			);

			// Warm request returns identical result
			const warm = await dispatch(url);
			const warmBytes = await warm.response.arrayBuffer();
			await warm.settle();
			expect(warm.response.status).toBe(200);
			expect(warmBytes.byteLength).toBe(staticWoff2Bytes.byteLength);
		});

		it('handles conditional requests with ETag', async () => {
			const url =
				'https://fontsource.test/fonts/abel@5.0.0/latin-400-normal.woff2';
			const warm = await dispatch(url);
			await warm.response.arrayBuffer();
			await warm.settle();

			const etag = warm.response.headers.get('ETag');
			expect(etag).toBeTruthy();

			const result = await dispatch(
				new Request(url, { headers: { 'If-None-Match': etag ?? '' } }),
			);
			await result.settle();
			expect(result.response.status).toBe(304);
		});

		it('serves variable font assets with floating version resolution', async () => {
			const result = await dispatch(
				'https://fontsource.test/fonts/recursive:vf@latest/latin-full-normal.woff2',
			);
			const bytes = await result.response.arrayBuffer();
			await result.settle();

			expect(result.response.status).toBe(200);
			expect(bytes.byteLength).toBe(variableWoff2Bytes.byteLength);
			expect(result.response.headers.get('Content-Type')).toBe('font/woff2');
		});
	});

	it.each([
		{ static: ['6.0.0'], variable: [] },
		{ static: [], variable: ['6.0.1'] },
		{ static: ['6.0.0'], variable: ['6.0.1'] },
		{ static: [], variable: [] },
	])(
		'resolves downloads from published packages absent from the catalog: %j',
		async (versions) => {
			await testEnv.METADATA.put(
				KV_KEYS.publishedPackages,
				JSON.stringify({
					...publishedPackages,
					'new-math':
						versions.static.length || versions.variable.length
							? { static: versions.static[0], variable: versions.variable[0] }
							: undefined,
				}),
			);
			expect(
				await jsonSnapshot('https://fontsource.test/v1/download/new-math'),
			).toMatchSnapshot();
		},
	);

	it('isolates rolling-deployment ZIP builds by destination and sibling versions', () => {
		const request = {
			mode: 'download',
			id: 'abel',
			staticVersion: '5.0.0',
		} as const;
		const pinned = { ...request, pinned: true };
		expect(
			new Set([
				getBuildKey(request),
				getBuildKey(pinned),
				getBuildKey({ ...pinned, variableVersion: '5.0.0' }),
				getBuildKey({ ...pinned, variableVersion: '6.0.0' }),
			]).size,
		).toBe(4);
	});

	it('does not reuse the static-only ZIP when the same version of the variable package becomes available', async () => {
		const url = 'https://fontsource.test/v1/download/new-math';
		await testEnv.FONTS.put(
			'downloads/new-math/static-6.0.0/variable-none.zip',
			'static only',
		);
		expect((await textSnapshot(url)).body).toBe('static only');
		await testEnv.METADATA.put(
			KV_KEYS.publishedPackages,
			JSON.stringify({ 'new-math': { static: '6.0.0', variable: '6.0.0' } }),
		);
		expect((await jsonSnapshot(url)).status).toBe(202);
		await testEnv.FONTS.put(
			'downloads/new-math/static-6.0.0/variable-6.0.0.zip',
			'both',
		);
		expect((await textSnapshot(url)).body).toBe('both');
	});

	it('rejects unsafe family identifiers before resolving download packages', async () => {
		const result = await dispatch(
			'https://fontsource.test/v1/download/abel%40latest',
		);
		expect(result.response.status).toBe(400);
		await result.response.text();
		await result.settle();
	});

	it('returns accepted while building, then serves the stored download with conditional caching', async () => {
		const url = 'https://fontsource.test/v1/download/recursive';
		await testEnv.FONTS.put(
			'recursive@5.0.0/download.zip',
			'old static-only zip',
		);
		const accepted = await dispatch(url);
		expect(accepted.response.status).toBe(202);
		expect(await accepted.response.json()).toEqual({
			state: 'building',
			version: '5.0.0',
		});
		expect(accepted.response.headers.get('Retry-After')).toBe('3');
		expect(accepted.response.headers.get('Cache-Control')).toBe('no-store');
		await accepted.settle();

		const archive = zipSync({
			LICENSE: new TextEncoder().encode('Example License'),
		});
		await testEnv.FONTS.put(
			'downloads/recursive/static-5.0.0/variable-5.0.0.zip',
			archive,
		);
		const ready = await dispatch(url);
		expect(ready.response.status).toBe(200);
		expect(ready.response.headers.get('Content-Disposition')).toBe(
			'attachment; filename="recursive.zip"',
		);
		expect(ready.response.headers.get('Cache-Control')).toBe(
			'public, no-cache',
		);
		expect(new Uint8Array(await ready.response.arrayBuffer())).toEqual(archive);
		await ready.settle();

		const etag = ready.response.headers.get('ETag');
		expect(etag).toBeTruthy();
		const conditional = await dispatch(
			new Request(url, { headers: { 'If-None-Match': etag ?? '' } }),
		);
		await conditional.settle();
		expect(conditional.response.status).toBe(304);
		expect(conditional.response.headers.get('Cache-Control')).toBe(
			'public, no-cache',
		);
	});

	it('builds only the verified version pair and preserves an already prepared exact archive', async () => {
		const url =
			'https://fontsource.test/v1/download/recursive?static=5.0.0&variable=5.0.0';
		const wrong = await dispatch(
			url.replace('variable=5.0.0', 'variable=5.0.1'),
		);
		expect(wrong.response.status).toBe(404);
		await wrong.settle();
		const first = await dispatch(url);
		expect(first.response.status).toBe(202);
		await first.settle();
		await testEnv.FONTS.put(
			'downloads/recursive/static-5.0.0/variable-5.0.0.zip',
			'verified pair',
		);
		await testEnv.METADATA.put(
			KV_KEYS.publishedPackages,
			JSON.stringify({ recursive: { static: '6.0.0' } }),
		);
		const ready = await dispatch(url);
		expect(ready.response.status).toBe(200);
		expect(await ready.response.text()).toBe('verified pair');
		await ready.settle();
	});
	it('does not expose exact-version download aliases', async () => {
		const builder = installArtifactBuilderMock(testEnv);
		const [staticZipResult, variableZipResult] = await Promise.all([
			dispatch('https://fontsource.test/fonts/recursive@5.0.0/download.zip'),
			dispatch('https://fontsource.test/fonts/recursive:vf@5.0.0/download.zip'),
		]);
		await Promise.all([staticZipResult.settle(), variableZipResult.settle()]);

		expect(staticZipResult.response.status).toBe(404);
		expect(variableZipResult.response.status).toBe(404);
		expect(builder.buildVersion).not.toHaveBeenCalled();
	});

	it('combines independent latest package versions in the canonical download', async () => {
		installArtifactBuilderMock(testEnv);
		await testEnv.METADATA.put(
			KV_KEYS.publishedPackages,
			JSON.stringify({ recursive: { static: '5.0.0', variable: '1.1.0' } }),
		);

		const accepted = await dispatch(
			'https://fontsource.test/v1/download/recursive',
		);
		expect(accepted.response.status).toBe(202);
		await accepted.response.json();
		await accepted.settle();

		await testEnv.FONTS.put(
			'downloads/recursive/static-5.0.0/variable-1.1.0.zip',
			zipSync({ LICENSE: new TextEncoder().encode('Example License') }),
		);

		const download = await dispatch(
			'https://fontsource.test/v1/download/recursive',
		);
		await download.response.arrayBuffer();
		await download.settle();

		const variableLatest = await dispatch(
			new Request(
				'https://fontsource.test/fonts/recursive:vf@latest/download.zip',
				{ redirect: 'manual' },
			),
		);
		const variableLatestResponse = variableLatest.response;
		await variableLatest.settle();

		expect(download.response.status).toBe(200);
		expect(download.response.headers.get('Content-Type')).toBe(
			'application/zip',
		);
		expect(download.response.headers.get('Content-Disposition')).toBe(
			'attachment; filename="recursive.zip"',
		);
		expect(
			await testEnv.FONTS.head(
				'downloads/recursive/static-5.0.0/variable-1.1.0.zip',
			),
		).not.toBeNull();

		expect(variableLatestResponse.status).toBe(302);
		expect(variableLatestResponse.headers.get('Location')).toBe(
			'/v1/download/recursive',
		);
	});

	it('serves version metadata and downloads for variable-only packages', async () => {
		installArtifactBuilderMock(testEnv);
		mockUpstreamResponses({
			[`${UPSTREAM_URLS.jsdelivrPackage}/@fontsource/recursive`]: new Response(
				'not found',
				{ status: 404 },
			),
			[`${UPSTREAM_URLS.jsdelivrPackage}/@fontsource-variable/recursive`]:
				new Response(JSON.stringify({ versions: [{ version: '1.1.0' }] })),
		});

		await testEnv.METADATA.put(
			KV_KEYS.publishedPackages,
			JSON.stringify({ recursive: { variable: '1.1.0' } }),
		);
		const versionResult = await dispatch(
			'https://fontsource.test/v1/version/recursive',
		);
		expect(await versionResult.response.json()).toEqual({
			latest: '',
			static: [],
			latestVariable: '1.1.0',
			variable: ['1.1.0'],
		});
		await versionResult.settle();

		const accepted = await dispatch(
			'https://fontsource.test/v1/download/recursive',
		);
		expect(accepted.response.status).toBe(202);
		expect(await accepted.response.json()).toEqual({
			state: 'building',
			version: '1.1.0',
		});
		await accepted.settle();

		await testEnv.FONTS.put(
			'downloads/recursive/static-none/variable-1.1.0.zip',
			zipSync({ LICENSE: new TextEncoder().encode('Example License') }),
		);

		const download = await dispatch(
			'https://fontsource.test/v1/download/recursive',
		);
		await download.response.arrayBuffer();
		await download.settle();

		expect(download.response.status).toBe(200);
	});

	it('reports a failed asynchronous download build', async () => {
		const builder = installArtifactBuilderMock(testEnv);
		builder.startBuild.mockResolvedValue({
			state: 'failed',
			buildKey: 'build:abel@5.0.0:download',
			status: 502,
			error: 'Artifact build failed',
		});
		expect(
			await jsonSnapshot('https://fontsource.test/v1/download/abel'),
		).toMatchSnapshot();
	});

	it('redirects variable latest CDN zip aliases to the canonical download endpoint', async () => {
		const { response, settle } = await dispatch(
			new Request(
				'https://fontsource.test/fonts/recursive:vf@latest/download.zip',
				{ redirect: 'manual' },
			),
		);
		await settle();

		expect(response.status).toBe(302);
		expect(response.headers.get('Location')).toBe('/v1/download/recursive');
		expect(response.headers.get('Cache-Control')).toBe('public, max-age=3600');
	});

	it('redirects static latest CDN zip aliases to the canonical download endpoint', async () => {
		const { response, settle } = await dispatch(
			new Request('https://fontsource.test/fonts/abel@latest/download.zip', {
				redirect: 'manual',
			}),
		);
		await settle();

		expect(response.status).toBe(302);
		expect(response.headers.get('Location')).toBe('/v1/download/abel');
		expect(response.headers.get('Cache-Control')).toBe('public, max-age=3600');
	});

	it('builds a cold file once and serves it from R2 afterwards', async () => {
		const builder = installArtifactBuilderMock(testEnv);
		builder.buildVersion.mockImplementation(async () => {
			await testEnv.FONTS.put(
				'abel@5.0.0/latin-400-normal.ttf',
				staticTtfBytes,
			);
			return { state: 'ready', buildKey: 'build:abel@5.0.0:static' };
		});
		const ttfUrl =
			'https://fontsource.test/fonts/abel@5.0.0/latin-400-normal.ttf';

		// Cold miss triggers build
		const cold = await dispatch(ttfUrl);
		const coldBytes = await cold.response.arrayBuffer();
		await cold.settle();
		expect(cold.response.status).toBe(200);
		expect(coldBytes.byteLength).toBe(staticTtfBytes.byteLength);
		expect(cold.response.headers.get('Content-Type')).toBe('font/ttf');
		expect(cold.response.headers.get('Cache-Control')).toBe(
			'public, max-age=31536000, immutable',
		);

		// Warm hit serves from R2
		const warm = await dispatch(ttfUrl);
		const warmBytes = await warm.response.arrayBuffer();
		await warm.settle();
		expect(warm.response.status).toBe(200);
		expect(warmBytes.byteLength).toBe(staticTtfBytes.byteLength);

		// Conditional request returns 304
		const etag = warm.response.headers.get('ETag');
		expect(etag).toBeTruthy();
		const notModified = await dispatch(
			new Request(ttfUrl, { headers: { 'If-None-Match': etag ?? '' } }),
		);
		await notModified.settle();
		expect(notModified.response.status).toBe(304);

		expect(builder.buildVersion).toHaveBeenCalledTimes(1);
		expect(builder.buildVersion).toHaveBeenCalledWith(
			expect.objectContaining({ mode: 'static' }),
		);
	});

	it('returns 502 when the artifact builder fails', async () => {
		const builder = installArtifactBuilderMock(testEnv);
		builder.buildVersion.mockResolvedValue({
			state: 'failed',
			buildKey: 'build:abel@5.0.0:static',
			status: 502,
			error: 'Artifact build failed',
		});
		expect(
			await jsonSnapshot(
				'https://fontsource.test/fonts/abel@5.0.0/latin-400-normal.ttf',
			),
		).toMatchSnapshot();
	});

	it('short-circuits unpublished exact-version files before the builder runs', async () => {
		const builder = installArtifactBuilderMock(testEnv);
		mockUpstreamResponses({
			[`${UPSTREAM_URLS.jsdelivrPackage}/@fontsource/abel@5.0.0?structure=flat`]:
				new Response(
					JSON.stringify({
						files: [],
					}),
					{ status: 200 },
				),
		});

		const result = await dispatch(
			'https://fontsource.test/fonts/abel@5.0.0/latin-400-normal.woff2',
		);
		const payload = (await result.response.json()) as {
			status: number;
			error: string;
		};
		await result.settle();

		expect(result.response.status).toBe(404);
		expect(payload.error).toBe(
			'Requested file latin-400-normal.woff2 not found for abel@5.0.0',
		);
		expect(builder.buildVersion).not.toHaveBeenCalled();
	});

	it('rejects missing exact package versions before the builder runs', async () => {
		const builder = installArtifactBuilderMock(testEnv);
		mockUpstreamResponses({
			[`${UPSTREAM_URLS.npmRegistry}/@fontsource/abel/9.9.9`]: new Response(
				'not found',
				{ status: 404 },
			),
		});

		const result = await dispatch(
			'https://fontsource.test/fonts/abel@9.9.9/latin-400-normal.woff2',
		);
		const payload = (await result.response.json()) as {
			status: number;
			error: string;
		};
		await result.settle();

		expect(result.response.status).toBe(404);
		expect(payload.error).toBe('Unable to resolve version "9.9.9"');
		expect(builder.buildVersion).not.toHaveBeenCalled();
	});

	it('falls back to the builder while jsdelivr is behind npm', async () => {
		const builder = installArtifactBuilderMock(testEnv);
		builder.buildVersion.mockImplementation(async () => {
			await testEnv.FONTS.put(
				'abel@5.0.0/latin-400-normal.woff2',
				staticWoff2Bytes,
			);
			return { state: 'ready', buildKey: 'build:abel@5.0.0:static' };
		});
		mockUpstreamResponses({
			[`${UPSTREAM_URLS.jsdelivrPackage}/@fontsource/abel@5.0.0?structure=flat`]:
				new Response('not found', { status: 404 }),
			[`${UPSTREAM_URLS.npmRegistry}/@fontsource/abel/5.0.0`]: new Response(
				JSON.stringify({ version: '5.0.0' }),
			),
		});

		const result = await dispatch(
			'https://fontsource.test/fonts/abel@5.0.0/latin-400-normal.woff2',
		);
		const bytes = await result.response.arrayBuffer();
		await result.settle();

		expect(result.response.status).toBe(200);
		expect(bytes.byteLength).toBe(staticWoff2Bytes.byteLength);
	});

	it('returns 502 when version lookup upstream fails', async () => {
		mockUpstreamResponses({
			[`${UPSTREAM_URLS.jsdelivrPackage}/@fontsource/recursive`]: new Response(
				'boom',
				{ status: 500 },
			),
			[`${UPSTREAM_URLS.jsdelivrPackage}/@fontsource-variable/recursive`]:
				new Response('boom', { status: 500 }),
		});
		expect(
			await jsonSnapshot('https://fontsource.test/v1/version/recursive'),
		).toMatchSnapshot();

		const conditional = await dispatch(
			new Request('https://fontsource.test/v1/version/recursive', {
				headers: { 'If-None-Match': '*' },
			}),
		);
		expect(conditional.response.status).toBe(502);
		expect(conditional.response.headers.has('ETag')).toBe(false);
		await conditional.response.arrayBuffer();
		await conditional.settle();
	});
});
