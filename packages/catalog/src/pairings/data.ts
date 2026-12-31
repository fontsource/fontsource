import type {
	FaceFamily,
	Sheet as FaceSheet,
} from '@fontsource-utils/formats/pairings';
export const scriptSamples: Record<string, string> = {
	Latn: 'en',
	Arab: 'ar',
	Deva: 'hi',
	Cyrl: 'uk',
	Jpan: 'ja',
	Kore: 'ko',
	Hans: 'zh-Hans',
	Hant: 'zh_Hant',
	Beng: 'bn',
	Hebr: 'he',
	Taml: 'ta',
	Ethi: 'am',
	Geor: 'ka',
};

export interface Profile {
	id: string;
	name: string;
	classifications: string[];
	tags: string[];
	versions: { static: string; variable?: string };
	scripts: string[];
}

// Shared Han code points do not establish regional character forms.
export const regionalScripts = ['Hans', 'Hant', 'Jpan', 'Kore'];
export interface Sheet extends FaceSheet {
	// Advances of A-Z and a-z at 1000 units/em, plus Latin x and cap heights.
	metrics?: { advances: number[]; x: number; cap: number; flatLatin?: boolean };
}

export interface Family extends FaceFamily, Profile {
	sheets: Record<string, Sheet>;
}
export type Catalog = Record<string, Family>;
export const category = (family: Profile) =>
	[
		'monospace',
		'slab-serif',
		'serif',
		'sans-serif',
		'handwriting',
		'display',
	].find((c) => family.classifications.includes(c)) ?? 'other';
