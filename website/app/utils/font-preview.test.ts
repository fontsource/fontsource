import { MantineProvider } from '@mantine/core';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { FamilyIdentity } from '@/components/font-page/FamilyPageShell';
import {
	getFamilyWeightLabel,
	getFontFamilyStack,
	getPreviewStylePresets,
	getRegistrySourcePreviewCSS,
	getWeightPreview,
	selectRegistryPreviewSource,
	specimenSettings,
	specimenSubset,
	withColorPreview,
	withLatinPreview,
} from './font-preview';
import type { RegistryFamily, RegistrySource } from './registry';

const registry: RegistryFamily = {
	id: 'example',
	family: 'Example',
	provider: 'fontsource',
	status: 'active',
	classifications: ['sans-serif'],
	tags: [],
	sourceModified: '2026-08-01',
	axes: [],
	languages: [],
	license: {
		id: 'OFL-1.1',
		url: 'https://example.com/license',
		text: 'License text',
	},
	provenance: { type: 'registry' },
	sources: [],
	previewSource: 'source',
	distribution: {
		static: [],
		characters: { type: 'all' },
	},
};

describe('getFamilyWeightLabel', () => {
	it('shows the same range for a variable preview and its published weights', () => {
		const range = { min: 100, max: 900, default: 400 };
		for (const weights of [[400], [100, 400, 900]]) {
			expect(getFamilyWeightLabel({ variable: true, weights }, range)).toBe(
				'Weights 100–900',
			);
		}
	});

	it('prefers the installed package range over a newer preview source', () => {
		expect(
			getFamilyWeightLabel(
				{ variable: true, weights: [400], weightRange: '300–800' },
				{ min: 100, max: 900, default: 400 },
			),
		).toBe('Weights 300–800');
	});

	it('counts fixed weights even when another axis is variable', () => {
		expect(getFamilyWeightLabel({ variable: true, weights: [400] }, 400)).toBe(
			'1 weight',
		);
		expect(
			getFamilyWeightLabel({ variable: false, weights: [400, 700] }, 400),
		).toBe('2 weights');
	});
});

describe('getFontFamilyStack', () => {
	it('uses the static family when variable metadata is unavailable', () => {
		const metadata = {
			id: 'fraunces',
			family: 'Fraunces',
			variable: true,
		};

		expect(getFontFamilyStack(metadata, false, registry)).toBe(
			'"Fraunces", "Fallback Outline"',
		);
		expect(getFontFamilyStack(metadata, true, registry)).toBe(
			'"Fraunces Variable", "Fallback Outline"',
		);
	});

	it('uses a Registry preview context instead of family IDs', () => {
		const metadata = {
			id: 'unrelated-name',
			family: 'Specialist',
			variable: false,
		};

		expect(
			getFontFamilyStack(metadata, false, {
				...registry,
				previewContext: {
					fallbackFamilies: ['Noto Sans JP', 'sans-serif'],
				},
			}),
		).toContain('"Noto Sans JP", sans-serif');
	});
});

describe('getRegistrySourcePreviewCSS', () => {
	const staticSource = {
		sha256: 'static-400',
		filename: 'example.ttf',
		path: 'files/example.ttf',
		format: 'ttf',
		size: 1,
		fontVersion: null,
		style: 'normal',
		type: 'static',
		weight: 400,
	} satisfies RegistrySource;

	it('renders the family heading before the preview font has loaded', () => {
		const identity = createElement(FamilyIdentity, {
			metadata: {
				id: 'example',
				family: 'Example',
				category: 'sans-serif',
				weights: [400],
				styles: ['normal'],
				defSubset: 'latin',
				variable: false,
				version: '6.0.0',
				source: '',
				lastModified: '2026-08-01',
			},
			registry: {
				...registry,
				displayName: 'Example Sans',
				languages: ['en_Latn'],
				sources: [staticSource],
				previewSource: staticSource.sha256,
			},
		});
		const html = renderToStaticMarkup(
			createElement(MantineProvider, {}, identity),
		);
		expect(html).toMatch(/<h1\b[^>]*>Example Sans<\/h1>/);
	});

	it('loads the exact static Registry source', () => {
		expect(getRegistrySourcePreviewCSS(staticSource)).toMatchInlineSnapshot(`
			"@font-face {
			  font-family: 'Fontsource Registry Preview';
			  font-style: normal;
			  font-display: block;
			  font-weight: 400;
			  src: url(https://api.fontsource.org/v1/sources/static-400) format(truetype);
			}"
		`);
	});

	it('lets the browser choose a color source without preloading the original preview', () => {
		const preview = withColorPreview(
			{
				...registry,
				sources: [{ ...staticSource, previewUrl: '/preview.woff2' }],
				distribution: {
					characters: { type: 'all' },
					static: [
						{ style: 'normal', weight: 400, source: staticSource.sha256 },
					],
				},
			},
			[
				{
					weight: 400,
					style: 'normal',
					unicodeRange: '',
					sources: [
						{ filename: 'emoji.woff2', format: 'woff2', tech: 'color-COLRv1' },
						{ filename: 'emoji-svg.woff2', format: 'woff2', tech: 'color-SVG' },
					],
				},
			],
			'https://example.com/build/index.css',
		);
		const source = preview.sources[0];
		expect.assert(source);
		expect(source.previewUrl).toBeUndefined();
		expect(getRegistrySourcePreviewCSS(source)).toContain(
			'src: url(https://example.com/build/files/emoji.woff2) format(woff2) tech(color-COLRv1), url(https://example.com/build/files/emoji-svg.woff2) format(woff2) tech(color-SVG);',
		);
	});

	it('uses all-axis outlines and ordinary subsets together when COLRv1 cannot paint', async () => {
		const colorFace = (axisKey: 'MORF' | 'full') => ({
			axisKey,
			style: 'normal' as const,
			weight: '100 900',
			unicodeRange: 'U+20, U+41',
			sources: [
				{
					filename: `${axisKey}.woff2`,
					format: 'woff2' as const,
					tech: 'color-COLRv1' as const,
				},
				{ filename: `${axisKey}-mono.woff2`, format: 'woff2' as const },
			],
		});
		const preview = withColorPreview(
			{
				...registry,
				sources: [
					{
						...staticSource,
						type: 'variable',
						previewUrl: '/preview.woff2',
						axes: ['MORF', 'SHLN'].map((tag) => ({
							tag,
							min: 0,
							max: 100,
							default: 0,
						})),
					},
				],
			},
			[
				colorFace('MORF'),
				colorFace('full'),
				{
					axisKey: 'full',
					style: 'normal',
					weight: '100 900',
					unicodeRange: 'U+20, U+42',
					sources: [{ filename: 'plain.woff2', format: 'woff2' }],
				},
			],
			'https://example.com/build/index.css',
			[staticSource.sha256],
		);
		const [source] = preview.sources;
		expect.assert(source);
		expect(source.previewUrl).toBeUndefined();
		await expect(getRegistrySourcePreviewCSS(source)).toMatchFileSnapshot(
			'./__snapshots__/color-preview-fallback.css.snap',
		);
	});

	it('uses the complete Latin face only for covered specimens from the same source', () => {
		const source = {
			...staticSource,
			sha256: 'example',
			type: 'variable',
			weight: { min: 100, max: 900, default: 400 },
			axes: [{ tag: 'wght', min: 100, max: 900, default: 400 }],
			previewUrl: '/v1/sources/example/preview/1.woff2',
		} satisfies RegistrySource;
		const family = {
			...registry,
			sources: [source],
			previewSource: source.sha256,
			distribution: {
				characters: {
					type: 'subsets',
					defaultSubset: 'latin',
					subsets: [{ id: 'latin', definition: 'latin' }],
				},
				variable: [{ source: source.sha256, style: 'normal', axisKey: 'wght' }],
			},
		} satisfies RegistryFamily;
		const face = {
			subset: 'latin',
			style: 'normal',
			weight: '100 900',
			axisKey: 'wght',
			sliceIndex: 0,
			isVariable: true,
			axes: source.axes,
			unicodeRange: 'U+0020-007E,U+A0-FF',
			sources: [{ filename: 'latin.woff2', format: 'woff2' as const }],
		};
		const stylesheet = 'https://example.com/build/index.css';
		const [preview] = withLatinPreview(family, [face], stylesheet).sources;
		const subset = specimenSubset(preview, 'Hello!');
		expect(subset).toBe('https://example.com/build/files/latin.woff2');
		expect(specimenSubset(preview, '')).toBe(subset);
		expect(specimenSubset(preview, 'Hello κόσμε')).toBeUndefined();
		const [mixed] = withLatinPreview(
			{ ...family, sampleText: { short: 'Café' } },
			[face],
			stylesheet,
		).sources;
		expect(specimenSubset(mixed, 'Example')).toBeUndefined();
		expect(
			getRegistrySourcePreviewCSS(preview, 'Example Latin', subset),
		).toMatchInlineSnapshot(`
			"@font-face {
			  font-family: 'Example Latin';
			  font-style: normal;
			  font-display: block;
			  font-weight: 100 900;
			  src: url(https://example.com/build/files/latin.woff2) format(woff2), url(https://api.fontsource.org/v1/sources/example/preview/1.woff2) format(woff2), url(https://api.fontsource.org/v1/sources/example) format(truetype);
			}"
		`);
		const [otherSource] = withLatinPreview(
			{
				...family,
				distribution: {
					...family.distribution,
					variable: [{ source: 'other', style: 'normal', axisKey: 'wght' }],
				},
			},
			[face],
			stylesheet,
		).sources;
		expect(specimenSubset(otherSource, 'Example')).toBeUndefined();
		for (const incompatible of [
			{ ...face, axes: [] },
			{ ...face, unicodeRange: 'U+20-40' },
			{
				...face,
				sources: [{ ...face.sources[0], tech: 'color-COLRv1' as const }],
			},
		]) {
			const [original] = withLatinPreview(
				family,
				[incompatible],
				stylesheet,
			).sources;
			expect(specimenSubset(original, 'Hello!')).toBeUndefined();
		}
	});

	it('preserves a variable source weight range', () => {
		const source = {
			...staticSource,
			sha256: 'variable-standard',
			filename: 'example.otf',
			path: 'files/example.otf',
			format: 'otf',
			style: 'italic',
			type: 'variable',
			weight: { min: 100, max: 900, default: 450 },
			axes: [{ tag: 'wght', min: 100, max: 900, default: 450 }],
		} satisfies RegistrySource;

		expect(getRegistrySourcePreviewCSS(source)).toMatchInlineSnapshot(`
			"@font-face {
			  font-family: 'Fontsource Registry Preview';
			  font-style: italic;
			  font-display: block;
			  font-weight: 100 900;
			  src: url(https://api.fontsource.org/v1/sources/variable-standard) format(opentype);
			}"
		`);
	});

	it('keeps a variable weight range when the source declares a package variant', () => {
		const source = {
			...staticSource,
			sha256: 'variable-standard',
			filename: 'example.ttf',
			path: 'files/example.ttf',
			format: 'ttf',
			style: 'normal',
			declaredVariant: { weight: 400, style: 'normal' },
			type: 'variable',
			weight: { min: 100, max: 900, default: 400 },
			axes: [{ tag: 'wght', min: 100, max: 900, default: 400 }],
		} satisfies RegistrySource;

		expect(getRegistrySourcePreviewCSS(source)).toContain(
			'font-weight: 100 900;',
		);
		const previewCSS = getRegistrySourcePreviewCSS({
			...source,
			previewUrl: '/v1/sources/variable-standard/preview/1.woff2',
		});
		expect(previewCSS).toMatchInlineSnapshot(`
			"@font-face {
			  font-family: 'Fontsource Registry Preview';
			  font-style: normal;
			  font-display: block;
			  font-weight: 100 900;
			  src: url(https://api.fontsource.org/v1/sources/variable-standard/preview/1.woff2) format(woff2), url(https://api.fontsource.org/v1/sources/variable-standard) format(truetype);
			}"
		`);
	});

	it('supports a source-specific preview family name', () => {
		expect(
			getRegistrySourcePreviewCSS(staticSource, 'Preview static-400'),
		).toContain("font-family: 'Preview static-400';");
	});

	it('ignores an invalid source URL instead of breaking the preview', () => {
		expect(
			getRegistrySourcePreviewCSS({
				...staticSource,
				previewUrl: 'https://%',
			}),
		).toBe('');
	});
});

describe('selectRegistryPreviewSource', () => {
	const staticNormal = {
		sha256: 'static-normal-400',
		filename: 'normal.ttf',
		path: 'files/normal.ttf',
		format: 'ttf',
		size: 1,
		fontVersion: null,
		style: 'normal',
		type: 'static',
		weight: 400,
	} satisfies RegistrySource;
	const staticItalic = {
		...staticNormal,
		sha256: 'static-italic-700',
		filename: 'italic.ttf',
		style: 'italic',
		weight: 700,
	} satisfies RegistrySource;
	const variableItalic = {
		...staticItalic,
		sha256: 'variable-italic',
		filename: 'italic-variable.ttf',
		type: 'variable',
		weight: { min: 100, max: 900, default: 400 },
		axes: [{ tag: 'wght', min: 100, max: 900, default: 400 }],
	} satisfies RegistrySource;
	const family = {
		...registry,
		sources: [staticNormal, staticItalic, variableItalic],
		previewSource: staticNormal.sha256,
		distribution: {
			static: [
				{ weight: 400, style: 'normal', source: staticNormal.sha256 },
				{ weight: 700, style: 'italic', source: staticItalic.sha256 },
			],
			variable: [
				{
					axisKey: 'standard',
					style: 'italic',
					source: variableItalic.sha256,
				},
			],
			characters: { type: 'all' as const },
		},
	} satisfies RegistryFamily;

	it('compares only the weights distributed for the selected style', () => {
		expect(getWeightPreview(family, 'italic')).toMatchInlineSnapshot(`
			{
			  "css": "@font-face {
			  font-family: 'Fontsource Registry Preview static-norma Weights italic 0';
			  font-style: italic;
			  font-display: block;
			  font-weight: 700;
			  src: url(https://api.fontsource.org/v1/sources/static-italic-700) format(truetype);
			}",
			  "family": "Fontsource Registry Preview static-norma Weights italic 0",
			  "weights": [
			    700,
			  ],
			}
		`);
	});

	it('offers exact styles only, not nearest weights or fallback faces', () => {
		expect(
			getPreviewStylePresets(family, {
				variable: false,
				weights: [400, 700],
				styles: ['normal', 'italic'],
			}),
		).toEqual([{ style: 'normal', weight: 400 }]);
		expect(
			getPreviewStylePresets(family, {
				variable: true,
				weights: [400],
				styles: ['normal', 'italic'],
			}),
		).toEqual([{ style: 'italic', weight: 400 }]);
	});

	it('uses the full variable range even if the package only lists its default weight', () => {
		const source = {
			...variableItalic,
			style: 'normal' as const,
			weight: { min: 400, max: 600, default: 400 },
		};
		expect(
			getPreviewStylePresets(
				{
					...family,
					sources: [source],
					distribution: {
						characters: { type: 'all' },
						variable: [
							{ style: 'normal', axisKey: 'wght', source: source.sha256 },
						],
					},
				},
				{ variable: true, weights: [400], styles: ['normal'] },
			),
		).toEqual([
			{ style: 'normal', weight: 400 },
			{ style: 'normal', weight: 600 },
		]);
	});

	it('follows the selected variable style source', () => {
		expect(
			selectRegistryPreviewSource(family, {
				variableAvailable: true,
				style: 'italic',
				weight: 600,
			}),
		).toBe(variableItalic);
	});

	it('uses the nearest distributed static source', () => {
		expect(
			selectRegistryPreviewSource(family, {
				variableAvailable: false,
				style: 'italic',
				weight: 600,
			}),
		).toBe(staticItalic);
	});

	it('falls back to the registry preview source', () => {
		expect(
			selectRegistryPreviewSource(family, {
				variableAvailable: true,
				style: 'normal',
				weight: 400,
			}),
		).toBe(staticNormal);
	});
});

it('preserves fractional axes and explicitly disabled features in preview CSS', () => {
	expect(
		specimenSettings({ opsz: 12.5, wght: 450 }, { liga: false, tnum: true }),
	).toEqual({
		fontVariationSettings: '"opsz" 12.5, "wght" 450',
		fontFeatureSettings: '"liga" 0, "tnum" 1',
	});
});
