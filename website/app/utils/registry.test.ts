import { UnicodeSet } from '@ayuhito/unicode-set';
import type {
	GetSourceCapabilitiesResponse,
	ListLanguagesResponse,
} from '@fontsource-utils/api';
import { describe, expect, it } from 'vitest';

import {
	getPreviewText,
	getRecommendedPreviewText,
} from './language/catalog-text';
import { getSupportedRegistryPreviewText } from './language/language';
import {
	aboutLanguages,
	catalogLanguage,
	previewLanguagePayload,
	withShortSample,
} from './language/payload.server';
import { previewLanguages } from './language/preview';
import {
	findUnmappedCharacters,
	getCharacterCoverage,
	getRegistryCharacterGroups,
	getRegistrySourcePreviewStyle,
	getUnicodeCharacter,
	type RegistryFamily,
	type RegistrySource,
} from './registry';

const source = (
	sha256: string,
	type: 'static' | 'variable',
	weight: number,
): RegistrySource => ({
	sha256,
	filename: `${sha256}.ttf`,
	path: `files/${sha256}.ttf`,
	format: 'ttf',
	size: 1,
	fontVersion: null,
	style: 'normal',
	...(type === 'variable'
		? {
				type,
				weight,
				axes: [{ tag: 'wght', min: 100, max: 900, default: 400 }],
			}
		: { type, weight }),
});

const family = {
	id: 'example',
	family: 'Example',
	provider: 'fontsource',
	status: 'active',
	classifications: ['sans-serif'],
	tags: [],
	sourceModified: '2026-07-31',
	axes: ['wght'],
	languages: [],
	license: {
		id: 'OFL-1.1',
		url: 'https://example.com/license',
		text: 'License text',
	},
	provenance: { type: 'registry' },
	sources: [
		source('static-400', 'static', 400),
		source('variable-standard', 'variable', 400),
	],
	previewSource: 'variable-standard',
	distribution: {
		static: [{ weight: 400, style: 'normal', source: 'static-400' }],
		variable: [
			{
				axisKey: 'standard',
				style: 'normal',
				source: 'variable-standard',
			},
		],
		characters: { type: 'all' },
	},
} satisfies RegistryFamily;

const capabilities = {
	glyphCount: 7,
	codepointCount: 7,
	unicodeRange: 'U+0021, U+0031, U+0041, U+0061, U+00A9, U+0301, U+E000',
	features: { gsub: ['liga'], gpos: ['kern'] },
	outline: 'glyf',
	colorTables: [],
} satisfies GetSourceCapabilitiesResponse;

describe('registry character capabilities', () => {
	it('groups exact mapped characters without invisible codepoints', () => {
		const groups = getRegistryCharacterGroups(
			getCharacterCoverage(capabilities),
		);

		expect(groups).toEqual({
			all: ['!', '1', 'A', 'a', '©', '́', '\uE000'],
			letters: ['A', 'a'],
			marks: ['́'],
			numbers: ['1'],
			punctuation: ['!'],
			symbols: ['©', '\uE000'],
		});
		for (const characters of Object.values(groups)) {
			expect(groups.all).toEqual(expect.arrayContaining(characters));
		}
	});

	it('includes supplementary private-use mappings but excludes controls and separators', () => {
		const groups = getRegistryCharacterGroups(
			getCharacterCoverage({
				...capabilities,
				unicodeRange:
					'U+0000, U+0020, U+0378, U+200D, U+E000, U+F0000, U+100000',
			}),
		);
		expect(groups.all).toEqual(['\uE000', '\u{F0000}', '\u{100000}']);
		expect(groups.symbols).toEqual(groups.all);
	});

	it('counts overlapping inspected ranges once without dropping their endpoints', () => {
		const coverage = new UnicodeSet([66, [65, 70], 68]);
		expect(getRegistryCharacterGroups(coverage).all.join('')).toBe('ABCDEF');
		expect(findUnmappedCharacters('EFG', coverage)).toEqual(['G']);
	});

	it('reports unique visible characters without a cmap entry', () => {
		expect(
			findUnmappedCharacters(
				'A\uFE0F B? B',
				getCharacterCoverage(capabilities),
			),
		).toEqual(['B', '?']);
	});

	it('ignores malformed, reversed, and out-of-range capability entries', () => {
		expect(
			getRegistryCharacterGroups(
				getCharacterCoverage({
					...capabilities,
					unicodeRange: 'invalid, U+110000, U+0042-0041, U+4??, U+0041',
				}),
			),
		).toEqual({
			all: ['A'],
			letters: ['A'],
			marks: [],
			numbers: [],
			punctuation: [],
			symbols: [],
		});
	});

	it('rejects values that are not Unicode scalar values', () => {
		expect(getUnicodeCharacter(0x41)).toBe('A');
		expect(getUnicodeCharacter(-1)).toBeUndefined();
		expect(getUnicodeCharacter(0xd800)).toBeUndefined();
		expect(getUnicodeCharacter(0x110000)).toBeUndefined();
	});
});

describe('registry preview source', () => {
	it('uses the source-scoped face for glyph rendering', () => {
		expect(
			getRegistrySourcePreviewStyle({
				...source('static-700', 'static', 700),
				style: 'oblique',
				declaredVariant: { weight: 600, style: 'italic' },
			}),
		).toEqual({ fontStyle: 'italic', fontWeight: 600 });
		const variableSource = source('variable-standard', 'variable', 400);
		expect.assert(variableSource.type === 'variable');
		expect(
			getRegistrySourcePreviewStyle({
				...variableSource,
				weight: { min: 100, max: 900, default: 450 },
			}),
		).toEqual({ fontStyle: 'normal', fontWeight: 450 });
	});
});

describe('registry preview language', () => {
	const languages = [
		{
			id: 'ain_Kana',
			language: 'ain',
			script: 'Kana',
			direction: 'ltr',
			name: 'Ainu',
			sampleText: { short: 'アイヌ語' },
		},
		{
			id: 'ja_Jpan',
			language: 'ja',
			script: 'Jpan',
			direction: 'ltr',
			name: 'Japanese',
			sampleText: {
				short: '美しい日本語',
				long: '読みやすい日本語の文章です。',
			},
		},
	] satisfies ListLanguagesResponse;
	const japaneseFamily = {
		...family,
		languages: ['ain_Kana', 'ja_Jpan'],
		primaryScript: 'Jpan',
	};

	it('keeps search labels but only sends short samples to catalog and about pages', () => {
		expect(languages.map(withShortSample)).toEqual([
			languages[0],
			{ ...languages[1], sampleText: { short: '美しい日本語' } },
		]);
		expect(aboutLanguages(languages, japaneseFamily)).toEqual([
			{
				id: 'ain_Kana',
				language: 'ain',
				script: 'Kana',
				direction: 'ltr',
				name: 'Ainu',
			},
			{ ...languages[1], sampleText: { short: '美しい日本語' } },
		]);
	});

	it('keeps handoff labels and alternate-only specimens, including on older snapshots', () => {
		const handoff = {
			id: 'ar_Arab',
			language: 'ar',
			name: 'Arabic',
			script: 'Arab',
			direction: 'rtl',
		} as const;
		const supported = {
			id: 'en_Latn',
			language: 'en',
			name: 'English',
			script: 'Latn',
			sampleText: { short: 'A', long: 'A日' },
		};
		const catalog = [handoff, supported, ...languages];
		const font = { ...family, languages: [handoff.id] };
		const single = {
			...font,
			sources: [source('variable-standard', 'variable', 400)],
		};
		expect(
			previewLanguagePayload(catalog, single, capabilities).languages,
		).toEqual([handoff, supported]);
		expect(
			previewLanguagePayload(catalog, font, capabilities).languages,
		).toEqual(catalog);
		expect(previewLanguages(catalog, font, capabilities, '')).toEqual([
			handoff,
			supported,
		]);
		expect(
			previewLanguages(catalog, font, capabilities, 'U+30A0-30FF,U+8A9E'),
		).toEqual([handoff, supported, languages[0]]);
		expect(
			getSupportedRegistryPreviewText(
				{
					...single,
					subsetText: getPreviewText('latin'),
					sampleText: supported.sampleText,
				},
				'long',
				catalog,
				capabilities,
			),
		).toBe('A');
	});

	it('sends just the script recommendation for a large family and keeps the full picker available', () => {
		const catalog = [
			...languages,
			...Array.from({ length: 100 }, (_, i) => ({
				...languages[0],
				id: `other-${i}`,
			})),
		];
		// An older multi-source registry may have no coverage index yet.
		const font = { ...japaneseFamily, subsetText: getPreviewText('japanese') };
		const { languages: initial, languageCatalog } = previewLanguagePayload(
			catalog,
			font,
			capabilities,
		);
		expect(initial).toEqual([languages[1]]);
		expect(languageCatalog).toBeDefined();
		const menu = previewLanguages(
			catalog,
			font,
			capabilities,
			languageCatalog?.varyingRange,
		);
		expect(menu).toEqual(catalog);
		for (const options of [initial, menu]) {
			expect(
				getSupportedRegistryPreviewText(font, 'long', options, {
					...capabilities,
					unicodeRange: 'U+0000-FFFF',
				}),
			).toBe('読みやすい日本語の文章です。');
		}
	});

	it.each([{ languages: japaneseFamily.languages }, { languages: [] }])(
		'uses the supported script instead of the Latin default when membership is $languages',
		({ languages: membership }) => {
			const font = {
				...japaneseFamily,
				subsetText: getPreviewText('latin'),
				languages: membership,
				sources: [source('variable-standard', 'variable', 400)],
			};
			const coverage = {
				...capabilities,
				unicodeRange: 'U+65E5, U+672C, U+7F8E, U+8A9E, U+3044, U+3057',
			};
			const { languages: payload } = previewLanguagePayload(
				languages,
				font,
				coverage,
			);
			expect(
				getSupportedRegistryPreviewText(font, 'long', payload, coverage),
			).toBe('美しい日本語');
		},
	);

	it('uses mapped symbols instead of an English default for an unmapped script', () => {
		expect(
			getSupportedRegistryPreviewText(
				{ ...family, subsetText: getPreviewText('latin') },
				'short',
				[],
				{ ...capabilities, unicodeRange: 'U+E001-E003' },
			),
		).toBe('\uE001\uE002\uE003');
	});

	it('uses prose for Paragraph without changing which sources can show a language', () => {
		const english = {
			id: 'en_Latn',
			name: 'English',
			language: 'en',
			script: 'Latn',
			sampleText: { short: 'A', long: 'A longer phrase' },
		};
		const font = {
			...family,
			subsetText: getPreviewText('latin'),
			languages: [english.id],
		};
		const ascii = { ...capabilities, unicodeRange: 'U+0020-007E' };
		const payload = previewLanguages([english], font, ascii, '');
		const pangram = 'Sphinx of black quartz, judge my vow.';
		expect(catalogLanguage(english).sampleText?.short).toBe(pangram);
		expect(getSupportedRegistryPreviewText(font, 'short', payload, ascii)).toBe(
			pangram,
		);
		expect(
			previewLanguages([english], font, ascii, 'U+002C')[0].sampleText?.short,
		).toBe('The North Wind and the Sun');
		expect(
			getSupportedRegistryPreviewText(font, 'long', payload, ascii),
		).toContain('wrapped in a cloak.');
		expect(previewLanguages([english], font, ascii, 'U+0065')).toEqual([
			english,
		]);
	});

	it('offers supplemental titles without changing the catalog recommendation', () => {
		const bambara = {
			id: 'bm_Nkoo',
			language: 'bm',
			script: 'Nkoo',
			name: 'Bambara',
		};
		const nko = {
			id: 'nqo_Nkoo',
			language: 'nqo',
			script: 'Nkoo',
			name: 'N’Ko',
			sampleText: { short: 'ߒߞߏ' },
		};
		const font = {
			...family,
			subsetText: getPreviewText('nko'),
			primaryScript: 'Nkoo',
			languages: [bambara.id, nko.id],
		};
		const source = { ...capabilities, unicodeRange: 'U+0000-07FF' };
		const payload = previewLanguages([bambara, nko], font, source, '');
		expect(payload[0].sampleText?.short).toBeTruthy();
		expect(
			getSupportedRegistryPreviewText(font, 'short', payload, source),
		).toBe(nko.sampleText.short);
	});

	it('prefers a family’s preview subset to the package default', () => {
		expect(
			getRecommendedPreviewText({
				previewSubset: 'arabic',
				defSubset: 'latin',
			}),
		).toBe('الحب سماء لا تمطر غير الأحلام.');
	});

	it('keeps the reviewed family sample authoritative', () => {
		expect(
			getSupportedRegistryPreviewText(
				{
					...japaneseFamily,
					subsetText: getPreviewText('latin'),
					sampleText: { short: '家族の見本' },
				},
				'short',
				languages,
			),
		).toBe('家族の見本');
	});
});
