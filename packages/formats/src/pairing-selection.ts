import type { UnicodeSet } from '@ayuhito/unicode-set';

// The registry classifies some emoji and math faces as sans or serif.
// Require a text language and exclude specialist notation scripts.
export function supportsPairings(family: {
	status: string;
	classifications: readonly string[];
	languages?: readonly string[];
	primaryScript?: string;
}) {
	return (
		family.status === 'active' &&
		Boolean(family.languages?.length) &&
		!family.classifications.includes('symbols') &&
		!['Zmth', 'Zsym', 'Znam', 'Zsye'].includes(family.primaryScript ?? '')
	);
}

const sampleKeys: Record<string, string> = {
	en_Latn: 'en',
	uk_Cyrl: 'uk',
	vi_Latn: 'vi',
	ar_Arab: 'ar',
	hi_Deva: 'hi',
	ja_Jpan: 'ja',
	ko_Kore: 'ko',
	zh_Hans: 'zh-Hans',
	bn_Beng: 'bn',
	he_Hebr: 'he',
	ta_Taml: 'ta',
	am_Ethi: 'am',
	ka_Geor: 'ka',
};

export function sampleKey(id: string) {
	return Object.hasOwn(sampleKeys, id) ? sampleKeys[id] : id;
}

export const positions = ['heading', 'body'] as const;
export type Position = (typeof positions)[number];
export const setSize = 4;
export function covers(text: string, coverage: UnicodeSet) {
	for (const c of text) {
		if (
			!/^[\p{Cc}\p{Cf}\p{Cs}\p{Cn}\p{Z}]$/u.test(c) &&
			!coverage.has(c.codePointAt(0) ?? 0)
		) {
			return false;
		}
	}
	return true;
}
