export interface DiscoveryCoverage {
	families: string[];
	groups: { languages: string[]; members: number[] }[];
}

export type DiscoveryNames = Record<
	string,
	{ names: string[]; script?: string }
>;

interface DiscoveryLanguage {
	// Script and regional pages without a single language ID retain their subset.
	id?: string;
	label?: string;
	aliases?: string[];
	description?: string;
	intro: string;
}

// Keep public slugs stable even when the registry changes a display name.
export const discoveryLanguages: Record<string, DiscoveryLanguage> = {
	arabic: {
		id: 'ar_Arab',
		description:
			'Browse open-source Arabic fonts with native right-to-left previews. Compare connected letterforms, styles, and families ready to self-host.',
		intro:
			'Find Arabic typefaces for connected, right-to-left text, from long-form reading to display.',
	},
	bengali: {
		id: 'bn_Beng',
		description:
			'Explore open-source Bengali fonts with native previews for conjuncts and vowel marks, then self-host the family that suits your project.',
		intro:
			'Compare Bengali typefaces through conjuncts, vowel marks, and flowing native text.',
	},
	'chinese-hongkong': {
		aliases: ['香港中文', '繁體中文', 'Hongkong'],
		description:
			'Browse open-source Hong Kong Chinese fonts with native Traditional Chinese previews, compare regional forms, and self-host your choice.',
		intro:
			'Explore Hong Kong Chinese typefaces with native text and region-specific character forms.',
	},
	'chinese-simplified': {
		id: 'zh_Hans',
		description:
			'Explore open-source Simplified Chinese fonts in native headlines and body text. Compare families and self-host your selected typeface.',
		intro:
			'Try 汉字 and 字体 to check the spacing and detail of Simplified Chinese characters.',
	},
	'chinese-traditional': {
		id: 'zh_Hant',
		description:
			'Browse open-source Traditional Chinese fonts with native text previews. Inspect character detail, compare styles, and self-host your choice.',
		intro:
			'Try 漢字 and 字體 to check how clearly the strokes of Traditional Chinese characters read at small sizes.',
	},
	cyrillic: {
		aliases: ['кириллица'],
		description:
			'Browse open-source Cyrillic fonts across serif, sans serif, display, and handwriting styles, with live previews and easy self-hosting.',
		intro:
			'Find Cyrillic typefaces for clear interface text, distinctive headlines, and lettering.',
	},
	devanagari: {
		aliases: ['Devnagri', 'देवनागरी'],
		description:
			'Explore open-source Devanagari fonts with native previews for conjuncts and vowel marks, then self-host the right family for your project.',
		intro:
			'Compare Devanagari typefaces through conjuncts, headline forms, and vowel marks.',
	},
	greek: {
		id: 'el_Grek',
		description:
			'Browse open-source Greek fonts for body text, interfaces, and display typography. Preview your words and self-host with Fontsource.',
		intro:
			'Find Greek typefaces for readable text and expressive display work.',
	},
	gujarati: {
		id: 'gu_Gujr',
		description:
			'Explore open-source Gujarati fonts with native previews for vowel marks and conjunct forms, then self-host your selected family.',
		intro:
			'Compare Gujarati typefaces through native vowel marks, conjuncts, and overall rhythm.',
	},
	gurmukhi: {
		aliases: ['ਗੁਰਮੁਖੀ'],
		description:
			'Browse open-source Gurmukhi fonts, preview native letterforms and vowel signs, and self-host your chosen family with Fontsource.',
		intro:
			'Explore Gurmukhi typefaces through native letterforms, vowel signs, and spacing.',
	},
	hebrew: {
		id: 'he_Hebr',
		description:
			'Explore open-source Hebrew fonts with right-to-left previews. Compare readable and expressive styles, then self-host your choice.',
		intro:
			'Compare Hebrew typefaces in right-to-left text, from reading faces to display styles.',
	},
	japanese: {
		id: 'ja_Jpan',
		description:
			'Browse open-source Japanese fonts with native kana and kanji previews. Compare families for text and display, then self-host your choice.',
		intro:
			'Explore Japanese typefaces with kana and kanji together in native text.',
	},
	kannada: {
		id: 'kn_Knda',
		description:
			'Explore open-source Kannada fonts with native previews for rounded forms and conjuncts, then self-host your chosen family.',
		intro:
			'Compare Kannada typefaces through rounded forms, conjuncts, and native spacing.',
	},
	khmer: {
		id: 'km_Khmr',
		description:
			'Browse open-source Khmer fonts with native text previews. Inspect stacked forms, compare styles, and self-host your selected family.',
		intro:
			'Explore Khmer typefaces through stacked forms, proportions, and native text.',
	},
	korean: {
		id: 'ko_Kore',
		description:
			'Explore open-source Korean fonts with native Hangul previews. Compare text and display styles, then self-host your chosen family.',
		intro:
			'Compare Korean typefaces in Hangul, from quiet reading faces to display styles.',
	},
	tamil: {
		id: 'ta_Taml',
		description:
			'Browse open-source Tamil fonts with native text previews. Compare traditional and contemporary styles, then self-host your choice.',
		intro:
			'Find Tamil typefaces with the right rhythm for reading, interfaces, and display.',
	},
	telugu: {
		id: 'te_Telu',
		description:
			'Explore open-source Telugu fonts with native previews. Compare rounded letterforms and styles, then self-host your selected family.',
		intro:
			'Compare Telugu typefaces through rounded forms, native spacing, and character.',
	},
	thai: {
		id: 'th_Thai',
		description:
			'Browse open-source Thai fonts with native previews for marks and diacritics. Compare styles and self-host your chosen family.',
		intro:
			'Explore Thai typefaces through tone marks, diacritics, spacing, and native text.',
	},
	vietnamese: {
		id: 'vi_Latn',
		description:
			'Explore open-source Vietnamese fonts with native diacritic previews. Compare readable styles and self-host your chosen family.',
		intro:
			'Compare Vietnamese typefaces through dense diacritics and everyday reading.',
	},
};
