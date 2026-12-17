import { readFileSync } from 'node:fs';

import { UnicodeSet } from '@ayuhito/unicode-set';
import * as css from '@ayuhito/unicode-set/css';
import {
	createFontContext,
	type FontContext,
	inspectFont,
} from '@fontsource-utils/core';
import { strFromU8, unzipSync } from 'fflate';
import { beforeEach, describe, expect, it } from 'vitest';

import type { FamilyPreview } from '@/utils/preview-handoff';
import { createRegistryCodepointMatcher } from '@/utils/registry';
import { nonVisible, resolveCharacters } from './characters';
import {
	characterSelectionError,
	defaultOutput,
	groupFamilies,
	resolvePreview,
} from './model';
import {
	createToolArchive,
	runConversion,
	runPackageBuild,
} from './processing';

const fonts = new URL(
	'../../../../packages/core/tests/fixtures/fonts/',
	import.meta.url,
);
const job = { onProgress: () => {}, shouldStop: () => false };

async function readSource(ctx: FontContext, name: string) {
	const bytes = new Uint8Array(readFileSync(new URL(name, fonts)));
	return {
		id: 0,
		file: new File([bytes], name),
		inspection: await inspectFont(ctx, bytes),
	};
}

const preview: FamilyPreview = {
	text: 'Abba é XYZ',
	size: 42,
	tracking: 0,
	alignment: 'start',
	lineHeight: 1.15,
	axes: {},
	features: {},
};

describe('font exports', () => {
	let ctx: FontContext;
	beforeEach(() => {
		ctx = createFontContext();
		return () => ctx.destroy();
	});

	it('only includes a catalog license when its font converted', async () => {
		const catalog = {
			...(await readSource(ctx, 'synthetic-cff.otf')),
			registry: { family: 'Example', license: 'Fixture license' },
		};
		const local = {
			...(await readSource(ctx, 'abel-latin-400-normal.woff2')),
			id: 1,
		};
		const output = defaultOutput('converter');
		const converted = await runConversion([catalog], output, job);
		expect(converted.artifacts.map((file) => file.format)).toEqual([
			'woff2',
			'license',
		]);

		// CFF outlines can't be converted to TTF, but the other source can.
		const partial = await runConversion(
			[catalog, local],
			{
				...output,
				formats: { woff2: false, woff: false, ttf: true },
			},
			job,
		);
		expect(partial.artifacts.map((file) => file.format)).toEqual(['ttf']);
		expect(partial.errors[catalog.id]).toContain('TTF');
	});

	it('packages the restored catalog preview with matching CSS and license', async () => {
		const source = {
			...(await readSource(ctx, 'abel-latin-400-normal.woff2')),
			registry: {
				family: 'Abel',
				license: 'Fixture license',
				preview,
				styleCSS: '.specimen { font-size: 42px; }',
			},
		};
		// Removing the second, selected file clears the editor overrides.
		const { output, previewText } = resolvePreview(
			[source],
			{},
			{
				...defaultOutput('optimizer'),
				path: '/assets/fonts/',
				display: 'fallback',
				characters: {
					mode: 'text',
					linked: true,
					text: 'Daydream',
					subsets: [],
				},
			},
		);
		expect(previewText).toBe('Abba é XYZ');
		const { artifacts } = await runPackageBuild(
			groupFamilies([source]),
			output,
			job,
		);
		const zip = unzipSync(
			new Uint8Array(await createToolArchive(artifacts).arrayBuffer()),
		);
		const font = zip['abel/files/abel-custom-400-normal.woff2'];
		expect(font.length).toBeLessThan(source.file.size);
		const supports = createRegistryCodepointMatcher(
			await inspectFont(ctx, font),
		);
		for (const character of 'Abba é XYZ') {
			expect(supports(character.codePointAt(0) ?? 0)).toBe(true);
		}
		expect(supports(68)).toBe(false);
		const css = strFromU8(zip['abel/index.css']);
		expect(css).toContain('url(/assets/fonts/abel-custom-400-normal.woff2)');
		expect(css).toContain('font-display: fallback;');
		expect(css).toContain('U+58-5A');
		expect(css).toContain('.specimen { font-size: 42px; }');
		expect(strFromU8(zip['abel/LICENSE.txt'])).toBe('Fixture license');
	});

	it('preserves empty edits and independent text selections', async () => {
		const abel = {
			...(await readSource(ctx, 'abel-latin-400-normal.woff2')),
			registry: { family: 'Abel', license: 'OFL', preview },
		};
		const settings = defaultOutput('optimizer');
		settings.characters = {
			mode: 'text',
			linked: true,
			text: 'ABBA',
			subsets: [],
		};
		const empty = resolvePreview([abel], { text: '' }, settings);
		expect(characterSelectionError(empty.output.characters)).toBe(
			'Enter the text you want to keep.',
		);
		settings.characters.linked = false;
		expect(
			resolvePreview([abel], { text: 'Edited' }, settings).output.characters
				.text,
		).toBe('ABBA');
	});

	it('omits the original style if a requested feature is no longer retained', async () => {
		const source = {
			...(await readSource(ctx, 'recursive-latin-full-normal.ttf')),
			registry: {
				family: 'Recursive',
				license: 'OFL',
				preview: { ...preview, features: { pnum: true } },
				styleCSS: '.specimen { font-feature-settings: "pnum" 1; }',
			},
		};
		const { artifacts } = await runPackageBuild(
			groupFamilies([source]),
			{
				...defaultOutput('optimizer'),
				features: [],
				characters: { mode: 'text', subsets: [], text: '123' },
			},
			job,
		);
		const css = strFromU8(
			artifacts.find((item) => item.format === 'css')?.data ?? new Uint8Array(),
		);
		expect(css).toContain('@font-face');
		expect(css).not.toContain('.specimen');
	});

	it('reports distinct missing characters in code point order', async () => {
		const source = await readSource(ctx, 'abel-latin-400-normal.woff2');
		const { notices } = await runPackageBuild(
			groupFamilies([source]),
			{
				...defaultOutput('optimizer'),
				characters: { mode: 'text', subsets: [], text: 'A😀字😀' },
			},
			job,
		);
		expect(notices[0]).toContain(
			'2 characters in your selection (U+5B57, U+1F600)',
		);
	});

	it('does not offer an empty export when only spaces are supported', async () => {
		const source = await readSource(ctx, 'abel-latin-400-normal.woff2');
		const { errors, artifacts } = await runPackageBuild(
			groupFamilies([source]),
			{
				...defaultOutput('optimizer'),
				characters: { mode: 'text', subsets: [], text: '你好 世界' },
			},
			job,
		);
		expect(artifacts).toEqual([]);
		expect(Object.values(errors)[0]).toContain(
			'doesn’t support any visible characters',
		);
	});

	it('pins a variable font and emits CSS for every selected face', async () => {
		const source = await readSource(ctx, 'recursive-latin-full-normal.ttf');
		const groups = groupFamilies([source]);
		const { artifacts } = await runPackageBuild(
			groups,
			{ ...defaultOutput('optimizer'), fixedWeight: 700 },
			job,
		);
		const font = artifacts.find((item) => item.format === 'woff2');
		if (!font) {
			throw new Error('No WOFF2 produced');
		}
		const inspection = await inspectFont(ctx, font.data);
		expect(inspection.axes).toEqual([]);
		expect(inspection.weight).toBe(700);
		const batch = await runPackageBuild(
			[
				{
					...groups[0],
					sources: [
						{
							...source,
							id: 1,
							file: new File([new Uint8Array(font.data)], 'bold.woff2'),
							inspection,
						},
						{
							...source,
							id: 2,
							file: new File([new Uint8Array(font.data)], 'italic.woff2'),
							inspection: { ...inspection, style: 'italic' },
						},
					],
				},
			],
			defaultOutput('optimizer'),
			job,
		);
		const css = strFromU8(
			batch.artifacts.find((item) => item.format === 'css')?.data ??
				new Uint8Array(),
		);
		expect(css).toContain('font-weight: 700;');
		expect(css).toContain('700-normal.woff2');
		expect(css).toContain('700-italic.woff2');
	});
});

describe('optimizer character selection', () => {
	it('excludes exactly controls, format characters and separators from visible coverage', () => {
		const excluded: number[] = [];
		for (let point = 0; point <= 0x10ffff; point++) {
			if (/[\p{Cc}\p{Cf}\p{Z}]/u.test(String.fromCodePoint(point))) {
				excluded.push(point);
			}
		}
		expect(css.format(nonVisible)).toBe(css.format(new UnicodeSet(excluded)));
	});

	it('combines selected character sets', async () => {
		const codepoints = await resolveCharacters({
			mode: 'subsets',
			subsets: ['latin', 'greek'],
			text: '',
		});
		if (codepoints === 'all') {
			throw new Error('Expected a subset');
		}
		expect(codepoints.has(0x41)).toBe(true);
		expect(codepoints.has(0x391)).toBe(true);
	});

	it('retains supplementary and combining characters and rejects empty selections', async () => {
		const points = await resolveCharacters({
			mode: 'text',
			subsets: [],
			text: 'A😀e\u0301A\r\n\t',
		});
		expect([...points]).toEqual([65, 101, 769, 0x1f600]);
		await expect(
			resolveCharacters({ mode: 'text', subsets: [], text: ' \n' }),
		).rejects.toThrow('Enter the text');
		await expect(
			resolveCharacters({ mode: 'subsets', subsets: [], text: '' }),
		).rejects.toThrow('Choose at least one');
		expect(
			await resolveCharacters({ mode: 'all', subsets: [], text: '' }),
		).toBe('all');
	});
});
