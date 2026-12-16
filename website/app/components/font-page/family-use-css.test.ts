import type { FontFace } from '@fontsource-utils/core/css';
import { expect, it } from 'vitest';

import type { FontPageMetadata } from '@/utils/font-package';
import {
	buildFamilyUsageCSS,
	buildFamilyUseCSS,
	sharedVariableWeights,
	staticWeights,
} from './family-use-css';
import { resolveInstallation } from './installation';

const metadata = {
	id: 'example',
	family: 'Example',
	weights: [400, 700],
	styles: ['normal', 'italic'],
	defSubset: 'latin',
	variable: true,
	lastModified: '2026-08-01',
	category: 'sans-serif',
	version: '6.0.0',
	source: 'https://example.com',
} satisfies FontPageMetadata;
const output = { id: metadata.id, version: metadata.version };
const manifest = {
	schemaVersion: 1,
	family: 'Example',
	sourceModified: '2026-08-01',
} as const;
const regular: FontFace = {
	subset: 'latin',
	sliceIndex: 0,
	weight: 400,
	style: 'normal',
	isVariable: false,
	unicodeRange: 'U+0000-00FF',
	sources: [{ filename: 'example-latin-400-normal.woff2', format: 'woff2' }],
};

it('uses the available weight when a custom style excludes the selected weight', () => {
	const { usageCSS } = resolveInstallation(
		{
			version: metadata.version,
			metadata: { ...metadata, variable: false },
			manifest: {
				...manifest,
				faces: [regular, { ...regular, style: 'italic', weight: 700 }],
				entrypoints: { 'index.css': [0] },
			},
		},
		{
			isVariable: false,
			customSetup: true,
			selectedStyles: ['italic'],
			selectedWeights: [400],
			fontDisplay: 'swap',
		},
	);
	expect(usageCSS).toBe(`body {
  font-family: 'Example', sans-serif;
  font-weight: 700;
  font-style: italic;
}`);
});

it('uses the imported family without guessing a legacy weight or style', () => {
	expect(buildFamilyUsageCSS(metadata, false)).toBe(`body {
  font-family: 'Example', sans-serif;
}`);
	expect(buildFamilyUsageCSS(metadata, true)).toBe(`body {
  font-family: 'Example Variable', sans-serif;
}`);
});

it('generates a valid body rule for a variable family', () => {
	expect(buildFamilyUsageCSS(metadata, true, 400, 'normal')).toBe(`body {
  font-family: 'Example Variable', sans-serif;
  font-weight: 400;
  font-style: normal;
}`);
});

it('scopes copied preview styles to the specimen', () => {
	const css = buildFamilyUsageCSS(metadata, true, 600, 'italic', [
		'font-size: 42px',
		'font-variation-settings: "wdth" 80',
	]);
	expect(css).toBe(`.specimen {
  font-family: 'Example Variable', sans-serif;
  font-weight: 600;
  font-style: italic;
  font-size: 42px;
  font-variation-settings: "wdth" 80;
}`);
});

it('generates only published weight and style pairs as WOFF2', async () => {
	const faces: FontFace[] = [
		regular,
		{
			...regular,
			style: 'italic',
			sources: [
				{ filename: 'example-latin-400-italic.woff2', format: 'woff2' },
			],
		},
		{
			...regular,
			weight: 700,
			sources: [
				{ filename: 'example-latin-700-normal.woff2', format: 'woff2' },
			],
		},
		{
			...regular,
			subset: 'cyrillic',
			unicodeRange: 'U+0400-04FF',
			sources: [
				{ filename: 'example-cyrillic-400-normal.woff2', format: 'woff2' },
			],
		},
	];
	expect(staticWeights(faces, ['normal', 'italic'])).toEqual([400]);
	const css = buildFamilyUseCSS({
		...output,
		manifest: {
			...manifest,
			faces,
			entrypoints: {
				'index.css': [0, 3],
				'400.css': [0, 3],
				'400-italic.css': [1],
				'700.css': [2],
			},
		},
		styles: ['normal', 'italic'],
		weights: [400, 700],
		display: 'optional',
		delivery: 'cdn',
	});
	await expect(css).toMatchFileSnapshot(
		'./__snapshots__/family-use-static.css',
	);
});

it('uses published entrypoint order and coverage instead of reconstructing sliced or full-font faces', async () => {
	const japanese = { ...regular, subset: 'japanese' };
	const css = buildFamilyUseCSS({
		...output,
		manifest: {
			...manifest,
			faces: [
				{
					...japanese,
					unicodeRange: 'U+3000-30FF',
					sources: [
						{ filename: 'example-japanese-400-normal.woff2', format: 'woff2' },
					],
				},
				{
					...japanese,
					sliceIndex: 7,
					unicodeRange: 'U+3000-303F',
					sources: [
						{ filename: 'example-7-400-normal.woff2', format: 'woff2' },
					],
				},
				{
					...japanese,
					sliceIndex: 12,
					unicodeRange: 'U+3040-30FF',
					sources: [
						{ filename: 'example-12-400-normal.woff2', format: 'woff2' },
					],
				},
				{
					...regular,
					subset: 'all',
					weight: 700,
					unicodeRange: '',
					sources: [
						{ filename: 'example-all-700-normal.woff2', format: 'woff2' },
					],
				},
			],
			entrypoints: {
				'index.css': [1, 2],
				'400.css': [2, 1],
				'700.css': [3],
				'japanese.css': [0],
			},
		},
		styles: ['normal'],
		weights: [400, 700],
		display: 'swap',
		delivery: 'cdn',
	});
	await expect(css).toMatchFileSnapshot(
		'./__snapshots__/family-use-manifest.css',
	);
});

const variable: FontFace = {
	...regular,
	isVariable: true,
	axisKey: 'wdth',
	weight: '100 900',
	sources: [{ filename: 'example-latin-wdth-normal.woff2', format: 'woff2' }],
};

it('recommends only the weights shared by the selected variable styles', () => {
	expect(
		sharedVariableWeights(
			[variable, { ...variable, style: 'italic', weight: '500 700' }],
			'wdth',
			['normal', 'italic'],
		),
	).toEqual({ min: 500, max: 700 });
});

it('uses the selected variable bundle for self-hosting', async () => {
	const css = buildFamilyUseCSS({
		...output,
		manifest: {
			...manifest,
			faces: [
				{ ...variable, stretch: '75% 125%' },
				{
					...variable,
					axisKey: 'wght',
					sources: [
						{ filename: 'example-latin-wght-normal.woff2', format: 'woff2' },
					],
				},
			],
			entrypoints: { 'index.css': [1], 'wght.css': [1], 'wdth.css': [0] },
		},
		styles: ['normal'],
		weights: [],
		axis: 'wdth',
		display: 'swap',
		delivery: 'package',
	});
	await expect(css).toMatchFileSnapshot(
		'./__snapshots__/family-use-variable.css',
	);
});

it.each(['standard.css', 'standard-italic.css'])(
	'renders the emitted slant from %s',
	async (entrypoint) => {
		const css = buildFamilyUseCSS({
			...output,
			manifest: {
				...manifest,
				faces: [
					{
						...variable,
						subset: 'all',
						weight: '250 800',
						style: 'oblique 0deg 12deg',
						axisKey: 'standard',
						unicodeRange: '',
						sources: [
							{
								filename: 'example-all-standard-italic.woff2',
								format: 'woff2',
							},
						],
					},
				],
				entrypoints: { 'index.css': [0], [entrypoint]: [0] },
			},
			styles: ['oblique 0deg 12deg'],
			weights: [],
			axis: 'standard',
			display: 'optional',
			delivery: 'package',
		});
		await expect(css).toMatchFileSnapshot(
			'./__snapshots__/family-use-manifest-variable.css',
		);
	},
);
