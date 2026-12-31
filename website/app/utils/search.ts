import type { FontSummary } from './font-summary';

export const fontMatchAttributes = [
	'family',
	'displayName',
	'category',
] as const;

export type FontComparison =
	{ kind: 'spacing' } | { kind: 'style'; reason: string };
export type FontAlternative = FontComparison & { original: string };

export type FontRecommendation =
	| FontAlternative
	| { kind: 'replacement'; original: string; originalId: string };

export interface RetiredSearchFamily {
	id: string;
	family: string;
	replacements: string[];
}

export interface FontMatch
	extends Pick<FontSummary, (typeof fontMatchAttributes)[number]> {
	objectID: string;
	recommendation?: FontRecommendation;
}

const normalizeSearchValue = (value: string) =>
	value.trim().toLowerCase().replace(/[_-]+/g, ' ');

export const scriptNames = new Intl.DisplayNames('en', { type: 'script' });

// Alternative names for the same selection, not separate landing pages.
export const languageAliases: Record<string, string[]> = {
	ar_Arab: ['العربية'],
	zh_Hans: ['简体中文', '简体字', '简体汉字'],
	zh_Hant: ['繁體中文', '繁體字', '繁體漢字'],
	ja_Jpan: ['kanji', '漢字', '日本語'],
	ja_Hira: ['ひらがな'],
	ja_Kana: ['カタカナ'],
	ko_Kore: ['hangul', 'hangeul', '한국어', '한글'],
	syc_Syrc: ['ܣܘܪܝܝܐ'],
	gez_Ethi: ['Ethiopic', 'ግዕዝ'],
	iu_Cans: ['ᐃᓄᒃᑎᑐᑦ'],
	lis_Lisu: ['Fraser alphabet'],
	zgh_Tfng: ['Amazigh', 'Berber'],
	my_Mymr: ['myanmar', 'မြန်မာစာ'],
	ckb_Arab: ['Sorani', 'کوردی'],
	hi_Deva: ['Devanagari', 'Devnagri'],
	ne_Deva: ['Nepalese'],
	or_Orya: ['oriya'],
	fa_Arab: ['farsi'],
	pa_Guru: ['Gurmukhi'],
	si_Sinh: ['Sinhalese'],
	ug_Arab: ['Uighur'],
};

// Accept unaccented Latin input without stripping marks in other scripts.
export const searchTerm = (text: string) =>
	normalizeSearchValue(text)
		.normalize('NFD')
		.replace(/(\p{Script=Latin})\p{M}+/gu, '$1')
		.normalize('NFC');

export function matchRank(terms: string[], query: string) {
	if (terms.includes(query)) {
		return 0;
	}
	if (terms.some((term) => term.startsWith(query))) {
		return 1;
	}
	return terms.some((term) => term.includes(query)) ? 2 : -1;
}

const MAX_SEARCH_QUERY_LENGTH = 128;

export const catalogQuery = (value: unknown) =>
	typeof value === 'string' ? value.slice(0, MAX_SEARCH_QUERY_LENGTH) : '';

export { MAX_SEARCH_QUERY_LENGTH, normalizeSearchValue };
