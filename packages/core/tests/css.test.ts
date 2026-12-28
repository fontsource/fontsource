import { expect, it } from 'vitest';

import {
	type CSSFontFace,
	generateCSS,
	generateCSSAssets,
	planCSSEntrypoints,
	renderFontFaceRule,
	resolveFontFaces,
} from '../src/css';
import type { FontConfig, FontFace, VariableAxisConfig } from '../src/types';

const latin: FontFace = {
	subset: 'latin',
	weight: 400,
	style: 'normal',
	isVariable: false,
	unicodeRange: 'U+0000-00FF',
	sliceIndex: 0,
	sources: [{ format: 'woff2', filename: 'inter-latin-400-normal.woff2' }],
};
const variable: FontFace = {
	...latin,
	weight: '100 900',
	isVariable: true,
	axisKey: 'wght',
	sources: [{ format: 'woff2', filename: 'inter-latin-wght-normal.woff2' }],
};
const wght = { min: 100, max: 900 };
const config: FontConfig = {
	id: 'inter',
	family: 'Inter',
	subsets: ['latin'],
	weights: [400],
	styles: ['normal', 'italic'],
	unicodeRange: { latin: 'U+0000-00FF' },
};

// Keep the actual order and contents of all the generated stylesheets in one diff.
const stylesheets = (
	family: string,
	faces: FontFace[],
	axes?: VariableAxisConfig,
) =>
	generateCSSAssets(family, faces, { variable: axes })
		.map(({ filename, content }) => `/* ${filename} */\n${content}`)
		.join('\n');

it('publishes all static and variable imports from their configurations', async () => {
	const regular = {
		...config,
		subsets: ['latin', 'latin-ext'],
		weights: [400, 700],
		unicodeRange: { latin: 'U+0000-00FF', 'latin-ext': 'U+0100-024F' },
	};
	const weighted = { ...config, weights: [], variable: { wght } };
	const italic = {
		...config,
		id: 'example',
		family: 'Example',
		variable: { wght, ital: { min: 0, max: 1 } },
	};
	await expect(
		stylesheets('Inter', resolveFontFaces(regular)),
	).toMatchFileSnapshot('./__snapshots__/css/config-static.css');
	await expect(
		stylesheets('Inter', resolveFontFaces(weighted), weighted.variable),
	).toMatchFileSnapshot('./__snapshots__/css/config-variable.css');
	await expect(
		stylesheets('Example', resolveFontFaces(italic), italic.variable),
	).toMatchFileSnapshot('./__snapshots__/css/grouped-variable-ital-axis.css');
});

it('keeps custom axis imports lowercase and distinguishes standard from all axes', async () => {
	const recursive = {
		...config,
		id: 'recursive',
		family: 'Recursive',
		weights: [300, 700],
		variable: {
			MONO: { min: 0, max: 1 },
			wght: { min: 300, max: 700 },
			slnt: { min: -15, max: 0 },
		},
	};
	const faces = resolveFontFaces(recursive, ['MONO', 'standard', 'full']);
	expect(faces.map((face) => face.axisKey)).toEqual([
		'MONO',
		'MONO',
		'standard',
		'standard',
		'full',
		'full',
	]);
	await expect(
		stylesheets('Recursive', faces, recursive.variable),
	).toMatchFileSnapshot('./__snapshots__/css/config-variable-axis-keys.css');
});

it('publishes sparse static imports and selects the closest upright face before italic fallback', async () => {
	const italic: FontFace = {
		...latin,
		style: 'italic',
		sources: [{ format: 'woff2', filename: 'inter-latin-400-italic.woff2' }],
	};
	const bold = {
		...latin,
		weight: 700,
		sources: [{ format: 'woff2', filename: 'inter-latin-700-normal.woff2' }],
	} satisfies FontFace;
	const oblique: FontFace = {
		...latin,
		style: 'oblique 12deg',
		unicodeRange: '',
		sources: [{ format: 'woff2', filename: 'oblique.woff2' }],
	};
	await expect(stylesheets('Inter', [latin, italic, bold])).toMatchFileSnapshot(
		'./__snapshots__/css/grouped-static-asymmetric.css',
	);
	await expect(stylesheets('Inter', [italic, bold])).toMatchFileSnapshot(
		'./__snapshots__/css/grouped-static-normal-fallback.css',
	);
	await expect(stylesheets('Inter', [italic])).toMatchFileSnapshot(
		'./__snapshots__/css/grouped-static-italic-only.css',
	);
	await expect(stylesheets('Oblique', [oblique])).toMatchFileSnapshot(
		'./__snapshots__/css/grouped-static-oblique-only.css',
	);
});

it('chooses index.css from bundled faces, not standalone subset imports', () => {
	const entries = planCSSEntrypoints([
		{ ...latin, style: 'oblique 10deg', variantStyle: 'normal' },
		{ ...latin, style: 'italic', sliceIndex: 1 },
	]);
	expect(entries['latin.css']).toEqual([0]);
	expect(entries['index.css']).toEqual([1]);
});

it('uses numbered slices in aggregate imports and keeps direct static imports', async () => {
	const japanese = {
		...latin,
		subset: 'japanese',
		unicodeRange: '',
		sources: [{ format: 'woff2', filename: 'japanese.woff2' }],
	} satisfies FontFace;
	const slices: FontFace[] = [
		{
			...japanese,
			sliceIndex: 1,
			unicodeRange: 'U+3041-3042',
			sources: [
				{ format: 'woff2', filename: 'inter-japanese-400-normal-1.woff2' },
			],
		},
		{
			...japanese,
			sliceIndex: 2,
			unicodeRange: 'U+3044-3045',
			sources: [
				{ format: 'woff2', filename: 'inter-japanese-400-normal-2.woff2' },
			],
		},
	];
	const legacy = {
		format: 'woff',
		filename: 'inter-latin-400-normal.woff',
	} as const;
	const faces: FontFace[] = [
		{ ...latin, sources: [...latin.sources, legacy] },
		{
			...latin,
			subset: 'latin-ext',
			unicodeRange: 'U+0100-024F',
			sources: [
				{ format: 'woff2', filename: 'inter-latin-ext-400-normal.woff2' },
			],
		},
		japanese,
		...slices,
	];
	await expect(stylesheets('Inter', faces)).toMatchFileSnapshot(
		'./__snapshots__/css/grouped-static-comprehensive.css',
	);
	const multiAxis: FontFace[] = [
		{
			...variable,
			sources: [
				...variable.sources,
				{ format: 'woff', filename: 'inter-latin-wght-normal.woff' },
			],
		},
		{
			...variable,
			subset: 'latin-ext',
			style: 'oblique 10deg 10deg',
			weight: '400',
			axisKey: 'slnt',
			unicodeRange: 'U+0100-024F',
			sources: [
				{ format: 'woff2', filename: 'inter-latin-ext-slnt-italic.woff2' },
			],
		},
		...slices.map(
			({ sliceIndex, unicodeRange }): FontFace => ({
				...variable,
				subset: 'japanese',
				weight: '300 800',
				sliceIndex,
				unicodeRange,
				sources: [
					{
						format: 'woff2',
						filename: `inter-japanese-wght-normal-${sliceIndex}.woff2`,
					},
				],
			}),
		),
	];
	await expect(stylesheets('Inter', multiAxis, { wght })).toMatchFileSnapshot(
		'./__snapshots__/css/grouped-variable-comprehensive.css',
	);
});

it('uses only published variable bundles, independently of casing and emitted slant', async () => {
	const italic: FontFace = {
		...variable,
		style: 'italic',
		sources: [{ format: 'woff2', filename: 'inter-latin-wght-italic.woff2' }],
	};
	const full: FontFace = {
		...variable,
		axisKey: 'full',
		variantStyle: 'normal',
		style: 'oblique 0deg 15deg',
		sources: [{ format: 'woff2', filename: 'inter-full.woff2' }],
	};
	const custom: FontFace = {
		...variable,
		axisKey: 'CASL',
		sources: [{ format: 'woff2', filename: 'inter-CASL.woff2' }],
	};
	const axes = { wght, CASL: { min: 0, max: 1 } };
	await expect(stylesheets('Inter', [italic], { wght })).toMatchFileSnapshot(
		'./__snapshots__/css/grouped-variable-italic-only.css',
	);
	await expect(
		stylesheets('Inter', [italic, custom, full, variable], axes),
	).toMatchFileSnapshot('./__snapshots__/css/grouped-variable-bundles.css');
	// A source may expose more axes than the package actually publishes.
	await expect(stylesheets('Inter', [full], { wght })).toMatchFileSnapshot(
		'./__snapshots__/css/grouped-variable-full-only.css',
	);
	await expect(
		stylesheets('Inter', [full, custom], { wght }),
	).toMatchFileSnapshot('./__snapshots__/css/grouped-variable-partial.css');
});

it('keeps both slices in the italic and root imports of an oblique-only variable font', async () => {
	const slices = [
		{ sliceIndex: 7, unicodeRange: 'U+3041-3042' },
		{ sliceIndex: 12, unicodeRange: 'U+3044-3045' },
	].map(
		({ sliceIndex, unicodeRange }): FontFace => ({
			...variable,
			subset: 'japanese',
			sliceIndex,
			unicodeRange,
			style: 'oblique 0deg 15deg',
			sources: [{ format: 'woff2', filename: `japanese-${sliceIndex}.woff2` }],
		}),
	);
	await expect(stylesheets('Fixture', slices, { wght })).toMatchFileSnapshot(
		'./__snapshots__/css/grouped-variable-oblique-slices.css',
	);
});

it('renders fixed and ranged widths, preserving the Variable suffix exactly once', async () => {
	const width: FontFace = {
		...variable,
		axisKey: 'wdth',
		weight: '400',
		stretch: '75% 125%',
		sources: [
			{ format: 'woff2', filename: 'testfont-latin-wdth-normal.woff2' },
		],
	};
	await expect(
		stylesheets('TestFont Variable', [width], { wdth: { min: 75, max: 125 } }),
	).toMatchFileSnapshot('./__snapshots__/css/grouped-variable-wdth.css');
	await expect(
		generateCSS('TestFont', [{ ...width, stretch: '100%' }]),
	).toMatchFileSnapshot('./__snapshots__/css/face-variable-fixed-width.css');
});

it('distinguishes a math subset from an unrestricted face', async () => {
	const math: FontFace = {
		...latin,
		subset: 'math',
		unicodeRange: 'U+2190-2300',
		sources: [{ format: 'woff2', filename: 'noto-sans-math-400-normal.woff2' }],
	};
	await expect(generateCSS('Noto Sans Math', [math])).toMatchFileSnapshot(
		'./__snapshots__/css/faces-math.css',
	);
	await expect(stylesheets('Noto Sans Math', [math])).toMatchFileSnapshot(
		'./__snapshots__/css/grouped-math.css',
	);
	await expect(
		generateCSS('Noto Sans Math', [{ ...math, unicodeRange: '' }]),
	).toMatchFileSnapshot('./__snapshots__/css/faces-math-unrestricted.css');
});

it('preserves published CJK filenames, ranges, display and URL overrides', async () => {
	const faces: FontFace[] = [
		{
			...variable,
			subset: 'chinese-simplified',
			sliceIndex: 4,
			unicodeRange: 'U+1F1E9-1F1F5',
			sources: [
				{ format: 'woff2', filename: 'noto-sans-sc-4-wght-normal.woff2' },
			],
		},
		{
			...variable,
			subset: 'chinese-simplified',
			sliceIndex: 5,
			unicodeRange: 'U+FEE3,U+FEF3',
			sources: [
				{ format: 'woff2', filename: 'noto-sans-sc-5-wght-normal.woff2' },
			],
		},
	];
	await expect(
		generateCSS('Noto Sans SC', faces, {
			display: 'optional',
			resolver: ({ source }) => `https://example.com/5.3.0/${source.filename}`,
		}),
	).toMatchFileSnapshot('./__snapshots__/css/faces-published-cjk.css');
});

it('preserves standalone WOFF, fixed slant and unrecognized axis faces', async () => {
	await expect(
		generateCSS('Inter', [
			{
				...latin,
				sources: [{ format: 'woff', filename: 'inter-latin-400-normal.woff' }],
			},
		]),
	).toMatchFileSnapshot('./__snapshots__/css/face-static-woff.css');
	await expect(
		generateCSS('TestFont', [
			{
				...variable,
				weight: '300 600',
				style: 'oblique 12deg',
				axisKey: 'standard',
				sources: [
					{ format: 'woff2', filename: 'testfont-latin-standard-italic.woff2' },
				],
			},
		]),
	).toMatchFileSnapshot('./__snapshots__/css/face-variable-fixed-slant.css');
	await expect(
		generateCSS('Inter', [
			{
				...variable,
				axisKey: 'none',
				sources: [{ format: 'woff2', filename: 'no-axis.woff2' }],
			},
		]),
	).toMatchFileSnapshot('./__snapshots__/css/face-variable-no-axis.css');
});

it('defaults to wght when the declared custom axis was not published', () => {
	const assets = generateCSSAssets('Inter', [variable], {
		variable: { CTRS: { min: 0, max: 100 }, wght },
	});
	expect(assets.map(({ filename }) => filename)).toEqual([
		'wght.css',
		'index.css',
	]);
	expect(assets[1].content).toBe(assets[0].content);
});

it('emits the correct legacy format and decimal slant', async () => {
	await expect(
		generateCSS(
			'Inter',
			[
				{
					...latin,
					style: 'oblique 12.5deg',
					sources: [{ format: 'ttf', filename: 'inter-latin-400-normal.ttf' }],
				},
			],
			{ display: 'block' },
		),
	).toMatchFileSnapshot('./__snapshots__/css/face-static-ttf.css');
});

it('renders one combined preview stylesheet for each configuration', async () => {
	const preview: FontConfig = {
		...config,
		styles: ['normal'],
		formats: ['woff2', 'woff'],
	};
	const cjk: FontConfig = {
		id: 'noto-sans-jp',
		family: 'Noto Sans JP',
		subsets: ['japanese'],
		weights: [400],
		styles: ['normal'],
		formats: ['woff2'],
		subsetSlices: {
			japanese: [
				{ id: 1, unicodeRange: 'U+3000-303F' },
				{ id: 2, unicodeRange: 'U+3040-30FF' },
			],
		},
	};
	const recursive: FontConfig = {
		...preview,
		id: 'recursive',
		family: 'Recursive',
		weights: [300, 700],
		formats: ['woff2'],
		variable: { wght: { min: 300, max: 700 }, slnt: { min: -15, max: 0 } },
	};
	await expect(
		generateCSS('Inter', resolveFontFaces(preview)),
	).toMatchFileSnapshot(
		'./__snapshots__/css/config-combined-multiple-formats.css',
	);
	await expect(
		generateCSS('Noto Sans JP', resolveFontFaces(cjk)),
	).toMatchFileSnapshot('./__snapshots__/css/config-combined-sliced.css');
	await expect(
		generateCSS('Recursive', resolveFontFaces(recursive)),
	).toMatchFileSnapshot(
		'./__snapshots__/css/config-combined-variable-axis-keys.css',
	);
});

it('escapes family names and orders sources in regular and compact CSS', async () => {
	const face: CSSFontFace = {
		family: 'Example "Font"\\Name\n',
		style: 'oblique -20deg 10deg',
		weight: '100 900',
		isVariable: true,
		stretch: '75% 125%',
		unicodeRange: 'U+2190-2300',
		sources: [
			{ url: './font.woff2', format: 'woff2-variations' },
			{ url: './font.otf', format: 'opentype' },
		],
	};
	await expect(
		renderFontFaceRule(face, { display: 'optional' }),
	).toMatchFileSnapshot('./__snapshots__/css/rule-escaped.css');
	await expect(
		renderFontFaceRule(face, { display: 'optional', minify: true }),
	).toMatchFileSnapshot('./__snapshots__/css/rule-escaped.min.css');
});

it('distinguishes empty input from a face with no font file', () => {
	expect(generateCSSAssets('Inter', [])).toEqual([]);
	expect(() => generateCSS('Inter', [{ ...latin, sources: [] }])).toThrow(
		'renderFontFace requires at least one source',
	);
});

it('lists the latin face after sliced faces so latin wins for characters the slices also cover', () => {
	const slice = (sliceIndex: number): FontFace => ({
		...latin,
		subset: 'japanese',
		sliceIndex,
		unicodeRange: 'U+2019,U+3041',
		sources: [
			{
				format: 'woff2',
				filename: `noto-japanese-400-normal-${sliceIndex}.woff2`,
			},
		],
	});
	const ext: FontFace = { ...latin, subset: 'latin-ext' };
	const faces = [latin, ext, slice(1), slice(2)];
	const entries = planCSSEntrypoints(faces);
	expect(entries['index.css']).toEqual([1, 2, 3, 0]);
	expect(entries['400.css']).toEqual([1, 2, 3, 0]);
});
