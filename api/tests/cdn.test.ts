import { sha256 } from '@fontsource-utils/formats/content';
import type { PackageOutputManifest } from '@fontsource-utils/formats/package-output';
import {
	newMathArtifact,
	packageManifest,
	publishedPackages,
} from '@fontsource-utils/registry/testing/publication';
import { zipSync } from 'fflate';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getBuildKey } from '../shared/build.ts';
import { KV_KEYS, UPSTREAM_URLS } from '../worker/src/constants.ts';
import {
	staticTtfBytes,
	staticWoff2Bytes,
	variableWoff2Bytes,
} from './fixtures/fonts.ts';
import { historicalCatalog, slantedMetadata } from './fixtures/metadata.ts';
import {
	builder,
	dispatch,
	jsonSnapshot,
	mockBuildFailure,
	mockBuiltFiles,
	setupWorkerTest,
	testEnv,
	textSnapshot,
} from './helpers.ts';
import { forbidUpstream, mockUpstreamResponses } from './network.ts';
import { seedLatinView, seedView } from './package-view.ts';

describe('cdn routes', () => {
	beforeEach(setupWorkerTest);

	it.each([404, 503])(
		'serves legacy CSS from the exact package tree when the flat list returns %i',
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
			for (const [filename, expected] of [
				['index.css', 200],
				['missing.css', 404],
			] as const) {
				const css = await dispatch(`/css/abel@5.0.0/${filename}`);
				expect(css.status).toBe(expected);
				await css.text();
			}
		},
	);

	it('does not cache a missing historical catalog as an unknown family', async () => {
		await testEnv.METADATA.delete(KV_KEYS.catalog);
		const response = await dispatch('/css/abel@5.0.0/index.css');
		expect(response.status).toBe(502);
		expect(response.headers.get('Cache-Control')).toBe('no-store');
		await response.text();
	});

	it('pins candidates explicitly without advancing floating selectors or the download pair', async () => {
		const rc = '7.0.0-rc.0';
		const manifest = structuredClone(packageManifest);
		manifest.faces[0].sources[0].filename = 'abel-full-400-normal.woff2';
		mockUpstreamResponses({
			...(await seedLatinView('abel', 'Abel')),
			...(await seedView('abel', rc, false, manifest)),
			[`${UPSTREAM_URLS.jsdelivrPackage}/@fontsource/abel`]: Response.json({
				versions: [{ version: '6.0.0' }, { version: rc }, { version: '5.0.0' }],
			}),
		});
		const exact = await textSnapshot(`/css/abel@${rc}/index.css`);
		const floating = await textSnapshot('/css/abel@latest/index.css');
		const download = await jsonSnapshot('/v1/download/abel');
		expect({
			candidate: exact.body,
			latest: floating.body,
			download: download.body,
		}).toMatchSnapshot();
		await testEnv.FONTS.put(`abel@${rc}/full-400-normal.woff2`, 'candidate');
		expect(
			await (await dispatch(`/fonts/abel@${rc}/full-400-normal.woff2`)).bytes(),
		).toEqual(new TextEncoder().encode('candidate'));
		for (const selector of ['7', '7.0']) {
			expect(
				(await textSnapshot(`/css/abel@${selector}/index.css`)).status,
			).toBe(404);
		}
	});

	it('renders exact manifest entrypoints without legacy catalog coverage or formats', async () => {
		mockUpstreamResponses(
			await seedView('new-math', '6.0.0', false, packageManifest),
		);
		expect({
			pinned: await textSnapshot('/css/new-math@6.0.0/index.css'),
			floating: await textSnapshot('/css/new-math@latest/400.min.css'),
		}).toMatchSnapshot();
		const missing = await dispatch('/css/new-math@6.0.0/latin.css');
		expect(missing.status).toBe(404);
		await missing.text();

		mockBuiltFiles({
			'new-math@6.0.0/full-400-normal.woff2': staticWoff2Bytes,
		});
		const binary = await dispatch(
			'/fonts/new-math@6.0.0/full-400-normal.woff2',
		);
		expect(binary.status).toBe(200);
		expect(await binary.bytes()).toEqual(staticWoff2Bytes);
		expect(builder.buildVersion).toHaveBeenCalledWith(
			expect.objectContaining({ mode: 'static-web' }),
		);
		const absent = await dispatch('/fonts/new-math@6.0.0/full-400-normal.woff');
		expect(absent.status).toBe(404);
		await absent.text();
	});

	it('reuses exact published file references and never treats a floating blob date as a release date', async () => {
		const { manifest, bytes } = newMathArtifact();
		const version = '6.0.1';
		mockUpstreamResponses(
			await seedView(manifest.id, version, false, manifest.manifest),
		);
		const artifact = sha256(`@fontsource/new-math${version}`);
		const prefix = `prepared/new-math/static/${artifact}`;
		const body = JSON.stringify({
			...manifest,
			metadata: undefined,
		}).replaceAll(manifest.artifact, artifact);
		const marker = `${prefix}/manifest.json`;
		const key = `${prefix}/files/new-math-full-400-normal.woff2`;
		await testEnv.FONTS.put(key, bytes, {
			customMetadata: { sha256: sha256(bytes) },
		});
		const url = '/fonts/new-math@6.0.1/full-400-normal.woff2';
		await testEnv.FONTS.put(
			marker,
			body.replaceAll('/families/new-math/', '/families/other/'),
		);
		expect((await dispatch(url)).status).toBe(502);
		expect((await dispatch('/css/new-math@6.0.1/index.css')).status).toBe(200);
		await testEnv.FONTS.put(marker, body);
		using reads = vi.spyOn(testEnv.FONTS, 'get');
		const first = await dispatch(url);
		expect(await first.bytes()).toEqual(bytes);
		reads.mockClear();
		expect(
			(
				await dispatch(url, {
					headers: { 'If-None-Match': first.headers.get('etag') ?? '' },
				})
			).status,
		).toBe(304);
		expect(reads).toHaveBeenCalledTimes(1);
		await testEnv.METADATA.put(
			KV_KEYS.publishedPackages,
			JSON.stringify({ 'new-math': { static: version } }),
		);
		const floating = await dispatch(url.replace(version, 'latest'), {
			headers: {
				'If-Modified-Since': first.headers.get('last-modified') ?? '',
			},
		});
		expect(await floating.bytes()).toEqual(bytes);
		expect(floating.headers.has('Last-Modified')).toBe(false);
		expect(
			await testEnv.FONTS.head('new-math@6.0.1/full-400-normal.woff2'),
		).toBeNull();
		await testEnv.FONTS.delete(key);
		expect((await dispatch(url)).status).toBe(502);
		expect(builder.buildVersion).not.toHaveBeenCalled();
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
		const css = await textSnapshot('/css/new-math@6.0.0/index.css');
		const base = 'new-math@6.0.0/full-400-normal';
		expect(css.status).toBe(200);
		await expect(css.body).toMatchFileSnapshot(
			'./__snapshots__/color-sources.css',
		);

		await testEnv.FONTS.put(`${base}-svg.woff2`, 'svg');
		const url = `/fonts/${base}-svg`;
		expect(await (await dispatch(`${url}.woff2`)).bytes()).toEqual(
			new TextEncoder().encode('svg'),
		);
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
			await textSnapshot('/css/new-variable:vf@6.0.0/index.css'),
		).toMatchSnapshot();
		await testEnv.METADATA.put(
			KV_KEYS.publishedPackages,
			JSON.stringify({
				'new-variable': { variable: '6.0.0' },
			}),
		);
		builder.buildVersion.mockClear();
		const base = '/fonts/new-variable:vf@latest/japanese-wght-normal';
		expect((await textSnapshot(`${base}-8.woff2`)).status).toBe(404);
		expect(
			(await textSnapshot(`${base.replace('@latest', '@6.0.0-rc.0')}.woff2`))
				.status,
		).toBe(404);
		expect(builder.buildVersion).not.toHaveBeenCalled();
		const key = 'new-variable@6.0.0/variable/japanese-wght-normal';
		mockBuiltFiles({
			[`${key}.woff2`]: variableWoff2Bytes,
			[`${key}-7.woff2`]: staticWoff2Bytes,
		});
		for (const [suffix, bytes] of [
			['', variableWoff2Bytes],
			['-7', staticWoff2Bytes],
		] as const) {
			await testEnv.FONTS.delete(`${key}${suffix}.woff2`);
			builder.buildVersion.mockClear();
			const response = await dispatch(`${base}${suffix}.woff2`);
			expect(response.status).toBe(200);
			expect(await response.bytes()).toEqual(bytes);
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
			const result = await dispatch('/css/new-math@6.0.0/index.css');
			expect(result.status).toBe(502);
			await result.text();
		},
	);
	it.each([
		[
			'static',
			'recursive@latest/latin-400-normal.woff2',
			'recursive@6.0.0/latin-400-normal.woff2',
			'@fontsource-variable/recursive',
			staticWoff2Bytes,
		],
		[
			'variable',
			'recursive:vf@latest/latin-full-normal.woff2',
			'recursive@6.0.0/variable/latin-full-normal.woff2',
			'@fontsource/recursive',
			variableWoff2Bytes,
		],
	] as const)(
		'resolves floating %s assets without querying the other package',
		async (kind, path, key, unusedPackage, bytes) => {
			mockUpstreamResponses(
				await seedLatinView('recursive', 'Recursive', kind === 'variable'),
			);
			forbidUpstream(`${UPSTREAM_URLS.npmRegistry}/${unusedPackage}/6.0.0`);
			await testEnv.FONTS.put(key, bytes);
			const result = await dispatch(`/fonts/${path}`);
			expect(result.status).toBe(200);
			expect(result.headers.get('Content-Type')).toBe('font/woff2');
			expect(await result.bytes()).toEqual(bytes);
		},
	);

	it('serves 304 responses for If-Modified-Since through R2 preconditions', async () => {
		const url = '/fonts/abel@5.0.0/latin-400-normal.woff2';
		await testEnv.FONTS.put(
			'abel@5.0.0/latin-400-normal.woff2',
			staticWoff2Bytes,
		);

		const warm = await dispatch(url);
		await warm.arrayBuffer();

		const lastModified = warm.headers.get('Last-Modified');
		expect(lastModified).toBeTruthy();

		const notModified = await dispatch(url, {
			headers: {
				'If-Modified-Since': lastModified ?? '',
			},
		});

		expect(notModified.status).toBe(304);
		expect(notModified.headers.get('Last-Modified')).toBe(lastModified);
		expect(notModified.headers.get('ETag')).toBeTruthy();
	});

	it('skips upstream version resolution for pinned assets', async () => {
		forbidUpstream(`${UPSTREAM_URLS.jsdelivrPackage}/*`);
		await testEnv.FONTS.put(
			'abel@5.0.0/latin-400-normal.woff2',
			staticWoff2Bytes,
		);
		const result = await dispatch('/fonts/abel@5.0.0/latin-400-normal.woff2');
		expect(result.status).toBe(200);
		expect(await result.bytes()).toEqual(staticWoff2Bytes);
	});

	describe('public asset outputs', () => {
		it('generates correct CSS output', async () => {
			mockUpstreamResponses(await seedLatinView('abel', 'Abel'));
			expect(
				await textSnapshot('/css/abel@latest/index.css'),
			).toMatchSnapshot();
		});

		it('keeps v5 weight imports separate from numbered slices with the same name', async () => {
			await testEnv.METADATA.put(
				KV_KEYS.catalog,
				JSON.stringify({
					abel: {
						...historicalCatalog.abel,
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
			const css = await textSnapshot('/css/abel@5.0.0/100.css');
			expect(css.status).toBe(200);
			await expect(css.body).toMatchFileSnapshot(
				'./__snapshots__/legacy-weight.css',
			);
		});

		it('preserves both styles at pinned legacy subset URLs', async () => {
			await testEnv.METADATA.put(
				KV_KEYS.catalog,
				JSON.stringify({
					...historicalCatalog,
					familypack: {
						...historicalCatalog.familypack,
						styles: ['normal', 'italic'],
					},
				}),
			);
			const css = await textSnapshot('/css/familypack@5.0.0/latin.css');
			expect(css.status).toBe(200);
			await expect(css.body).toMatchFileSnapshot(
				'./__snapshots__/legacy-subset.css',
			);
		});

		it('serves minified CSS aliases', async () => {
			const response = await dispatch('/css/familypack@5/latin.min.css');
			const css = await response.text();

			expect(response.status).toBe(200);
			expect(css).toMatchSnapshot();
		});

		it('generates variable CSS output', async () => {
			mockUpstreamResponses(
				await seedLatinView('recursive', 'Recursive', true),
			);
			const response = await dispatch('/css/recursive:vf@latest/index.css');
			const css = await response.text();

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
							...historicalCatalog.abel,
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
				const css = await textSnapshot(`/css/${tag}/index.css`);
				expect(css.status).toBe(200);
				expect(css.body).toContain(`/fonts/${tag}/${file}`);
				expect(css.body.match(/@font-face/g)).toHaveLength(1);
				expect(css.body).not.toContain('unicode-range:');
				mockBuiltFiles({
					[`${id}@${version}/variable/${file}`]: variableWoff2Bytes,
				});
				const asset = await dispatch(`/fonts/${tag}/${file}`);
				expect(asset.status).toBe(200);
				expect(await asset.bytes()).toEqual(variableWoff2Bytes);
				const absent = await textSnapshot(
					`/fonts/${tag}/fallback-wght-italic.woff2`,
				);
				expect(absent.status).toBe(404);
				expect(builder.buildVersion).toHaveBeenCalledTimes(1);
			},
		);

		it('recovers missing v5 axes from the requested variable version, not the current sibling', async () => {
			const lineal = {
				...historicalCatalog.abel,
				id: 'lineal',
				family: 'Lineal',
			};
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
			const css = await textSnapshot('/css/lineal:vf@5.2.2/index.css');
			expect(css.status).toBe(200);
			expect(css.body).toContain('font-weight: 1 1000;');
			expect(css.body).toContain(`lineal:vf@5.2.2/${file}`);
		});

		it('serves published CSS filenames for custom variable axes', async () => {
			await testEnv.METADATA.put(
				KV_KEYS.catalog,
				JSON.stringify({
					...historicalCatalog,
					slanted: slantedMetadata,
				}),
			);

			const css = await textSnapshot('/css/slanted:vf@5.0.0/index.css');
			expect(css.status).toBe(200);
			await expect(css.body).toMatchFileSnapshot('./__snapshots__/slanted.css');

			for (const filename of ['mono.css', 'MONO.css']) {
				const customAxis = await dispatch(`/css/slanted:vf@5.0.0/${filename}`);
				const customAxisCss = await customAxis.text();
				expect(customAxis.status).toBe(200);
				expect(customAxisCss).toContain(
					'slanted:vf@5.0.0/latin-mono-normal.woff2',
				);
			}
		});

		it('serves immutable static fonts and honors conditional requests', async () => {
			const key = 'abel@5.0.0/latin-400-normal.woff2';
			await testEnv.FONTS.put(key, staticWoff2Bytes);
			const url = `/fonts/${key}`;
			const cold = await dispatch(url);
			expect(cold.status).toBe(200);
			expect(await cold.bytes()).toEqual(staticWoff2Bytes);
			expect(cold.headers.get('Content-Type')).toBe('font/woff2');
			for (const header of [
				'Cache-Control',
				'CDN-Cache-Control',
				'Cloudflare-CDN-Cache-Control',
			]) {
				expect(cold.headers.get(header), header).toBe(
					'public, max-age=31536000, immutable',
				);
			}

			const warm = await dispatch(url);
			expect(warm.status).toBe(200);
			expect(await warm.bytes()).toEqual(staticWoff2Bytes);
			const etag = warm.headers.get('ETag');
			expect(etag).toBeTruthy();

			const result = await dispatch(url, {
				headers: { 'If-None-Match': etag ?? '' },
			});
			expect(result.status).toBe(304);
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
			expect(await jsonSnapshot('/v1/download/new-math')).toMatchSnapshot();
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
		const url = '/v1/download/new-math';
		await testEnv.FONTS.put(
			'downloads/new-math/static-6.0.0/variable-none.zip',
			'static only',
		);
		expect(await (await dispatch(url)).bytes()).toEqual(
			new TextEncoder().encode('static only'),
		);
		await testEnv.METADATA.put(
			KV_KEYS.publishedPackages,
			JSON.stringify({ 'new-math': { static: '6.0.0', variable: '6.0.0' } }),
		);
		expect((await jsonSnapshot(url)).status).toBe(202);
		await testEnv.FONTS.put(
			'downloads/new-math/static-6.0.0/variable-6.0.0.zip',
			'both',
		);
		expect(await (await dispatch(url)).bytes()).toEqual(
			new TextEncoder().encode('both'),
		);
	});

	it('rejects unsafe family identifiers before resolving download packages', async () => {
		const result = await dispatch('/v1/download/abel%40latest');
		expect(result.status).toBe(400);
		await result.text();
	});

	it('returns accepted while building, then serves the stored download with conditional caching', async () => {
		const url = '/v1/download/recursive';
		await testEnv.FONTS.put(
			'recursive@6.0.0/download.zip',
			'old static-only zip',
		);
		const accepted = await dispatch(url);
		expect(accepted.status).toBe(202);
		expect(await accepted.json()).toEqual({
			state: 'building',
			version: '6.0.0',
		});
		expect(accepted.headers.get('Retry-After')).toBe('3');
		expect(accepted.headers.get('Cache-Control')).toBe('no-store');

		const archive = zipSync({
			LICENSE: new TextEncoder().encode('Example License'),
		});
		await testEnv.FONTS.put(
			'downloads/recursive/static-6.0.0/variable-6.0.0.zip',
			archive,
		);
		const ready = await dispatch(url);
		expect(ready.status).toBe(200);
		expect(ready.headers.get('Content-Disposition')).toBe(
			'attachment; filename="recursive.zip"',
		);
		expect(ready.headers.get('Cache-Control')).toBe('public, no-cache');
		expect(await ready.bytes()).toEqual(archive);

		const etag = ready.headers.get('ETag');
		expect(etag).toBeTruthy();
		const conditional = await dispatch(url, {
			headers: { 'If-None-Match': etag ?? '' },
		});
		expect(conditional.status).toBe(304);
		expect(conditional.headers.get('Cache-Control')).toBe('public, no-cache');
	});

	it('builds only the verified version pair and preserves an already prepared exact archive', async () => {
		const url = '/v1/download/recursive?static=6.0.0&variable=6.0.0';
		const wrong = await dispatch(
			url.replace('variable=6.0.0', 'variable=6.0.1'),
		);
		expect(wrong.status).toBe(404);
		const first = await dispatch(url);
		expect(first.status).toBe(202);
		await testEnv.FONTS.put(
			'downloads/recursive/static-6.0.0/variable-6.0.0.zip',
			'verified pair',
		);
		await testEnv.METADATA.put(
			KV_KEYS.publishedPackages,
			JSON.stringify({ recursive: { static: '6.0.0' } }),
		);
		const ready = await dispatch(url);
		expect(ready.status).toBe(200);
		expect(await ready.bytes()).toEqual(
			new TextEncoder().encode('verified pair'),
		);
	});
	it('does not expose exact-version download aliases', async () => {
		const [staticZipResult, variableZipResult] = await Promise.all([
			dispatch('/fonts/recursive@5.0.0/download.zip'),
			dispatch('/fonts/recursive:vf@5.0.0/download.zip'),
		]);

		expect(staticZipResult.status).toBe(404);
		expect(variableZipResult.status).toBe(404);
		expect(builder.buildVersion).not.toHaveBeenCalled();
	});

	it('combines independent latest package versions in the canonical download', async () => {
		await testEnv.METADATA.put(
			KV_KEYS.publishedPackages,
			JSON.stringify({ recursive: { static: '6.0.0', variable: '6.1.0' } }),
		);

		const accepted = await dispatch('/v1/download/recursive');
		expect(accepted.status).toBe(202);
		await accepted.json();

		await testEnv.FONTS.put(
			'downloads/recursive/static-6.0.0/variable-6.1.0.zip',
			zipSync({ LICENSE: new TextEncoder().encode('Example License') }),
		);

		const download = await dispatch('/v1/download/recursive');
		await download.arrayBuffer();

		expect(download.status).toBe(200);
		expect(download.headers.get('Content-Type')).toBe('application/zip');
		expect(download.headers.get('Content-Disposition')).toBe(
			'attachment; filename="recursive.zip"',
		);
	});

	it('serves version metadata and downloads for variable-only packages', async () => {
		mockUpstreamResponses({
			[`${UPSTREAM_URLS.jsdelivrPackage}/@fontsource/recursive`]: new Response(
				'not found',
				{ status: 404 },
			),
			[`${UPSTREAM_URLS.jsdelivrPackage}/@fontsource-variable/recursive`]:
				new Response(JSON.stringify({ versions: [{ version: '6.1.0' }] })),
		});

		await testEnv.METADATA.put(
			KV_KEYS.publishedPackages,
			JSON.stringify({ recursive: { variable: '6.1.0' } }),
		);
		const versionResult = await dispatch('/v1/version/recursive');
		expect(await versionResult.json()).toEqual({
			latest: '',
			static: [],
			latestVariable: '6.1.0',
			variable: ['6.1.0'],
		});

		const accepted = await dispatch('/v1/download/recursive');
		expect(accepted.status).toBe(202);
		expect(await accepted.json()).toEqual({
			state: 'building',
			version: '6.1.0',
		});

		await testEnv.FONTS.put(
			'downloads/recursive/static-none/variable-6.1.0.zip',
			zipSync({ LICENSE: new TextEncoder().encode('Example License') }),
		);

		const download = await dispatch('/v1/download/recursive');
		await download.arrayBuffer();

		expect(download.status).toBe(200);
	});

	it('reports a failed asynchronous download build', async () => {
		mockBuildFailure('startBuild');
		expect(await jsonSnapshot('/v1/download/abel')).toMatchSnapshot();
	});

	it.each([
		['recursive:vf', 'recursive'],
		['abel', 'abel'],
	])(
		'redirects the latest %s ZIP to its canonical download',
		async (tag, id) => {
			const response = await dispatch(`/fonts/${tag}@latest/download.zip`, {
				redirect: 'manual',
			});
			expect(response.status).toBe(302);
			expect(response.headers.get('Location')).toBe(`/v1/download/${id}`);
			expect(response.headers.get('Cache-Control')).toBe(
				'public, max-age=3600',
			);
		},
	);

	it('builds a cold file once and serves it from R2 afterwards', async () => {
		mockBuiltFiles({ 'abel@5.0.0/latin-400-normal.ttf': staticTtfBytes });
		const ttfUrl = '/fonts/abel@5.0.0/latin-400-normal.ttf';

		// Cold miss triggers build
		const cold = await dispatch(ttfUrl);
		const coldBytes = await cold.arrayBuffer();
		expect(cold.status).toBe(200);
		expect(coldBytes.byteLength).toBe(staticTtfBytes.byteLength);
		expect(cold.headers.get('Content-Type')).toBe('font/ttf');
		expect(cold.headers.get('Cache-Control')).toBe(
			'public, max-age=31536000, immutable',
		);

		// Warm hit serves from R2
		const warm = await dispatch(ttfUrl);
		const warmBytes = await warm.arrayBuffer();
		expect(warm.status).toBe(200);
		expect(warmBytes.byteLength).toBe(staticTtfBytes.byteLength);

		// Conditional request returns 304
		const etag = warm.headers.get('ETag');
		expect(etag).toBeTruthy();
		const notModified = await dispatch(ttfUrl, {
			headers: { 'If-None-Match': etag ?? '' },
		});
		expect(notModified.status).toBe(304);

		const unavailable = await dispatch(
			'/fonts/abel@5.0.0/latin-400-normal.otf',
		);
		expect(unavailable.status).toBe(404);
		expect(builder.buildVersion).toHaveBeenCalledTimes(1);
		expect(builder.buildVersion).toHaveBeenCalledWith(
			expect.objectContaining({ mode: 'static' }),
		);
	});

	it('returns 502 when the artifact builder fails', async () => {
		mockBuildFailure('buildVersion');
		expect(
			await jsonSnapshot('/fonts/abel@5.0.0/latin-400-normal.ttf'),
		).toMatchSnapshot();
	});

	it('short-circuits unpublished exact-version files before the builder runs', async () => {
		mockUpstreamResponses({
			[`${UPSTREAM_URLS.jsdelivrPackage}/@fontsource/abel@5.0.0?structure=flat`]:
				new Response(
					JSON.stringify({
						files: [],
					}),
					{ status: 200 },
				),
		});

		const result = await dispatch('/fonts/abel@5.0.0/latin-400-normal.woff2');
		const payload = (await result.json()) as {
			status: number;
			error: string;
		};

		expect(result.status).toBe(404);
		expect(payload.error).toBe(
			'Requested file latin-400-normal.woff2 not found for abel@5.0.0',
		);
		expect(builder.buildVersion).not.toHaveBeenCalled();
	});

	it('rejects missing exact package versions before the builder runs', async () => {
		mockUpstreamResponses({
			[`${UPSTREAM_URLS.npmRegistry}/@fontsource/abel/9.9.9`]: new Response(
				'not found',
				{ status: 404 },
			),
		});

		const result = await dispatch('/fonts/abel@9.9.9/latin-400-normal.woff2');
		const payload = (await result.json()) as {
			status: number;
			error: string;
		};

		expect(result.status).toBe(404);
		expect(payload.error).toBe('Unable to resolve version "9.9.9"');
		expect(builder.buildVersion).not.toHaveBeenCalled();
	});

	it('falls back to the builder while jsdelivr is behind npm', async () => {
		mockBuiltFiles({ 'abel@5.0.0/latin-400-normal.woff2': staticWoff2Bytes });
		mockUpstreamResponses({
			[`${UPSTREAM_URLS.jsdelivrPackage}/@fontsource/abel@5.0.0?structure=flat`]:
				new Response('not found', { status: 404 }),
			[`${UPSTREAM_URLS.npmRegistry}/@fontsource/abel/5.0.0`]: new Response(
				JSON.stringify({ version: '5.0.0' }),
			),
		});

		const result = await dispatch('/fonts/abel@5.0.0/latin-400-normal.woff2');
		const bytes = await result.arrayBuffer();

		expect(result.status).toBe(200);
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
		expect(await jsonSnapshot('/v1/version/recursive')).toMatchSnapshot();

		const conditional = await dispatch('/v1/version/recursive', {
			headers: { 'If-None-Match': '*' },
		});
		expect(conditional.status).toBe(502);
		expect(conditional.headers.has('ETag')).toBe(false);
		await conditional.arrayBuffer();
	});
});
