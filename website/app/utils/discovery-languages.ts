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
	'japanese-hiragana': {
		id: 'ja_Hira',
		label: 'Japanese (Hiragana)',
		intro:
			'Try ひらがな and compare the curves of ぬ, め and ね. For mixed text, check kanji and katakana separately.',
	},
	'japanese-katakana': {
		id: 'ja_Kana',
		label: 'Japanese (Katakana)',
		intro:
			'Compare the direction of the strokes in シ and ツ or ソ and ン. Check kanji and hiragana separately for mixed text.',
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
	akkadian: {
		id: 'akk_Xsux',
		label: 'Akkadian (Cuneiform)',
		intro:
			'Compare the angle and spacing of cuneiform wedges in Akkadian text.',
	},
	balinese: {
		id: 'ban_Bali',
		intro:
			'Try ᬩᬮᬶ and compare how the vowel signs fit around Balinese consonants.',
	},
	cherokee: {
		id: 'chr_Cher',
		intro:
			'Try ᏣᎳᎩ and compare the proportions of Cherokee syllabary characters.',
	},
	coptic: {
		id: 'cop_Copt',
		intro: 'Try ⲙⲛⲧⲣⲙⲛⲕⲏⲙⲉ and compare Coptic letterforms and word spacing.',
	},
	hittite: {
		id: 'hit_Xsux',
		label: 'Hittite (Cuneiform)',
		intro:
			'Check how clearly individual wedges stand out in Hittite cuneiform signs at smaller sizes.',
	},
	'javanese-script': {
		id: 'jv_Java',
		label: 'Javanese (Javanese script)',
		intro:
			'Compare the spacing of stacked consonants and vowel marks in Javanese script.',
	},
	'mongolian-traditional': {
		id: 'mn_Mong',
		label: 'Mongolian (Traditional)',
		intro: 'Compare the connected letterforms in traditional Mongolian script.',
	},
	phoenician: {
		id: 'phn_Phnx',
		intro:
			'Compare the strokes of Phoenician letters in right-to-left inscriptions.',
	},
	rohingya: {
		id: 'rhg_Rohg',
		label: 'Rohingya (Hanifi)',
		intro:
			'Compare the shapes of letters and vowel marks in right-to-left Hanifi Rohingya.',
	},
	santali: {
		id: 'sat_Olck',
		label: 'Santali (Ol Chiki)',
		intro:
			'Try ᱥᱟᱱᱛᱟᱲᱤ and compare the curves and spacing of Ol Chiki letters.',
	},
	'sundanese-script': {
		id: 'su_Sund',
		label: 'Sundanese (Sundanese script)',
		intro:
			'Compare the position of vowel signs above and below Sundanese letters.',
	},
	'classical-syriac': {
		id: 'syc_Syrc',
		intro:
			'Try ܫܠܡܐ and compare how Classical Syriac letters join from right to left.',
	},
	dzongkha: {
		id: 'dz_Tibt',
		intro:
			'Try རྫོང་ཁ་ and compare stacked consonants and the height of vowel marks in Dzongkha.',
	},
	geez: {
		id: 'gez_Ethi',
		label: 'Geʽez',
		intro:
			'Compare the proportions of Ethiopic characters and the word separator ፡ in Geʽez.',
	},
	inuktitut: {
		id: 'iu_Cans',
		intro:
			'Try ᐃᓄᒃᑎᑐᑦ to compare syllabic characters and smaller final consonants in Inuktitut.',
	},
	lisu: {
		id: 'lis_Lisu',
		intro:
			'Compare the upright and rotated forms of the Fraser alphabet and the spacing of Lisu tone marks.',
	},
	tifinagh: {
		id: 'zgh_Tfng',
		label: 'Tifinagh (Tamazight)',
		intro:
			'Try ⵜⴰⵎⴰⵣⵉⵖⵜ to compare the circles, lines and spacing of Tifinagh letters in Standard Moroccan Tamazight.',
	},
	abkhaz: {
		id: 'ab_Cyrl',
		intro: 'Try Аԥсны and compare the shapes of қ, ԥ and ҵ in Abkhaz Cyrillic.',
	},
	afrikaans: {
		id: 'af_Latn',
		intro:
			'Compare the spacing of ’n and the accents in words like reën and wêreld.',
	},
	albanian: {
		id: 'sq_Latn',
		intro: 'Try Shqipëria and compare the marks on ë and ç in Albanian text.',
	},
	amharic: {
		id: 'am_Ethi',
		intro: 'Try አማርኛ and compare the open spaces inside the Ethiopic letters.',
	},
	armenian: {
		id: 'hy_Armn',
		intro: 'Try Հայերեն to compare Armenian letter proportions and spacing.',
	},
	assamese: {
		id: 'as_Beng',
		intro:
			'Compare ৰ and ৱ in Assamese text and check how vowel signs sit around each letter.',
	},
	azerbaijani: {
		id: 'az_Latn',
		intro:
			'Try Azərbaycan and compare Ə, ə and the dotted and dotless forms of I.',
	},
	bambara: {
		id: 'bm_Latn',
		intro: 'Try Bamanankan and compare the shapes of ɛ, ɲ, ŋ and ɔ.',
	},
	bashkir: {
		id: 'ba_Cyrl',
		intro: 'Check the descenders on Ҙ, Ҡ and Ҫ in a line of Bashkir Cyrillic.',
	},
	basque: {
		id: 'eu_Latn',
		intro:
			'Try Euskal Herria and compare the spacing of tx, tz and ts in longer words.',
	},
	belarusian: {
		id: 'be_Cyrl',
		intro: 'Compare the mark above ў and the spacing around і in слоўнік.',
	},
	bhojpuri: {
		id: 'bho_Deva',
		intro:
			'Try भोजपुरी and compare how the vowel signs sit above and below each consonant.',
	},
	bodo: {
		id: 'brx_Deva',
		intro: 'Compare the Devanagari headline and spacing in बोडो text.',
	},
	bosnian: {
		id: 'bs_Latn',
		intro: 'Try č, ć, đ, š and ž in a line of Bosnian Latin text.',
	},
	breton: {
		id: 'br_Latn',
		intro:
			'Compare the spacing around the apostrophe in c’h and the tilde in Breton words like bezañ.',
	},
	bulgarian: {
		id: 'bg_Cyrl',
		intro:
			'Compare Bulgarian Cyrillic forms of д, л and т in regular and italic styles.',
	},
	burmese: {
		id: 'my_Mymr',
		intro:
			'Try မြန်မာ and compare how stacked consonants fit inside a line of Myanmar script.',
	},
	'cantonese-traditional': {
		id: 'yue_Hant',
		label: 'Cantonese (Traditional)',
		intro:
			'Try 粵語 and compare the detail of dense Traditional Chinese characters at small sizes.',
	},
	catalan: {
		id: 'ca_Latn',
		intro: 'Check how the middle dot sits between the two l’s in col·lecció.',
	},
	cebuano: {
		id: 'ceb_Latn',
		intro: 'Try Binisaya and compare the spacing of vowels in Cebuano words.',
	},
	'central-kurdish': {
		id: 'ckb_Arab',
		intro:
			'Try کوردی and compare the shapes of ڕ, ڵ and ۆ in right-to-left Sorani text.',
	},
	corsican: {
		id: 'co_Latn',
		intro:
			'Try a Corsican place name like Bastìa and compare the grave accent at small sizes.',
	},
	croatian: {
		id: 'hr_Latn',
		intro:
			'Compare č and ć at small sizes and check the spacing in dž, lj and nj.',
	},
	czech: {
		id: 'cs_Latn',
		intro: 'Compare the different shapes of the caron in č, ď, ň, ř and ť.',
	},
	danish: {
		id: 'da_Latn',
		intro: 'Compare æ, ø and å in Danish headlines and body text.',
	},
	divehi: {
		id: 'dv_Thaa',
		intro:
			'Compare the placement of vowel marks above and below right-to-left Thaana text.',
	},
	dogri: {
		id: 'doi_Deva',
		intro: 'Try डोगरी and compare the placement of vowel signs in Devanagari.',
	},
	dutch: {
		id: 'nl_Latn',
		intro:
			'Try IJsselmeer and compare the spacing of IJ at the start of a Dutch name.',
	},
	english: {
		id: 'en_Latn',
		intro:
			'Try “The quick brown fox jumps over the lazy dog” to compare every letter of the English alphabet.',
	},
	esperanto: {
		id: 'eo_Latn',
		intro: 'Compare the circumflexes in ĉ, ĝ, ĥ, ĵ and ŝ with the breve in ŭ.',
	},
	estonian: {
		id: 'et_Latn',
		intro: 'Check how clearly õ, ä, ö and ü stand apart in Estonian text.',
	},
	ewe: {
		id: 'ee_Latn',
		intro: 'Try Èʋegbe and compare the shapes of ɛ, ɖ, ƒ, ŋ and ʋ.',
	},
	faroese: {
		id: 'fo_Latn',
		intro: 'Try Føroyskt and compare the strokes in ð and ø alongside æ.',
	},
	filipino: {
		id: 'fil_Latn',
		intro:
			'Try Wikang Filipino and compare the spacing of ng and the tilde over ñ.',
	},
	finnish: {
		id: 'fi_Latn',
		intro: 'Try jää and yö to check how the dots align across adjacent vowels.',
	},
	french: {
		id: 'fr_Latn',
		intro:
			'Try cœur, français and été to compare the œ ligature, cedilla and acute accents.',
	},
	galician: {
		id: 'gl_Latn',
		intro: 'Try mañá and compare the height of the tilde and acute accent.',
	},
	georgian: {
		id: 'ka_Geor',
		intro:
			'Try ქართული and compare the rounded forms and spacing of Mkhedruli letters.',
	},
	german: {
		id: 'de_Latn',
		intro:
			'Try Straße and Größe to compare the sharp s and the spacing of umlauts.',
	},
	guarani: {
		id: 'gn_Latn',
		intro:
			'Try Avañe’ẽ and compare the tilde over vowels with the tilde over ñ.',
	},
	'haitian-creole': {
		id: 'ht_Latn',
		intro: 'Try Kreyòl ayisyen and compare the grave accents in è and ò.',
	},
	hausa: {
		id: 'ha_Latn',
		intro: 'Check the hooks on ɓ, ɗ and ƙ in a line of Hausa Latin text.',
	},
	hawaiian: {
		id: 'haw_Latn',
		intro:
			'Try ʻŌlelo Hawaiʻi to compare the ʻokina and the kahakō above long vowels.',
	},
	hindi: {
		id: 'hi_Deva',
		intro:
			'Try हिन्दी and compare the headline, conjuncts and vowel signs in Devanagari.',
	},
	'hmong-latin': {
		id: 'hmn_Latn',
		label: 'Hmong (Latin)',
		intro:
			'Try Hmoob and compare the spacing of doubled vowels and final tone letters.',
	},
	hungarian: {
		id: 'hu_Latn',
		intro:
			'Compare ő and ű with ö and ü to see how clearly double acute accents stand out.',
	},
	icelandic: {
		id: 'is_Latn',
		intro: 'Compare the ascenders and descenders of þ and ð alongside æ and ö.',
	},
	igbo: {
		id: 'ig_Latn',
		intro: 'Check the dots below ị, ọ and ụ and the dot above ṅ in Igbo text.',
	},
	indonesian: {
		id: 'id_Latn',
		intro:
			'Try Bahasa Indonesia and compare word spacing in longer Indonesian sentences.',
	},
	irish: {
		id: 'ga_Latn',
		intro: 'Compare the síneadh fada on á, é, í, ó and ú in Irish text.',
	},
	italian: {
		id: 'it_Latn',
		intro:
			'Try perché and città to compare acute and grave accents at the ends of words.',
	},
	'javanese-latin': {
		id: 'jv_Latn',
		label: 'Javanese (Latin)',
		intro: 'Compare é, è and ê in Latin-script Javanese text.',
	},
	kashmiri: {
		id: 'ks_Arab',
		intro: 'Try کٲشُر and compare vowel marks in right-to-left Kashmiri text.',
	},
	kazakh: {
		id: 'kk_Cyrl',
		intro: 'Compare Ә, Ғ, Қ, Ң, Ө, Ұ and Ү in Kazakh Cyrillic headlines.',
	},
	kinyarwanda: {
		id: 'rw_Latn',
		intro: 'Try Kinyarwanda and compare the spacing within ny and rw.',
	},
	konkani: {
		id: 'kok_Deva',
		intro:
			'Try कोंकणी and check the spacing of marks above the Devanagari headline.',
	},
	'kurdish-latin': {
		id: 'ku_Latn',
		label: 'Kurdish (Latin)',
		intro:
			'Try Kurmancî and compare the circumflexes and cedillas in ê, î, û, ç and ş.',
	},
	kyrgyz: {
		id: 'ky_Cyrl',
		intro: 'Compare the shapes of ң, ө and ү in Kyrgyz Cyrillic.',
	},
	lao: {
		id: 'lo_Laoo',
		intro:
			'Try ພາສາລາວ and ນ້ຳ to check the placement of vowel signs and tone marks.',
	},
	latvian: {
		id: 'lv_Latn',
		intro:
			'Compare the marks on ģ, ķ, ļ and ņ with the macrons in ā, ē, ī and ū.',
	},
	lithuanian: {
		id: 'lt_Latn',
		intro: 'Compare the hooks below ą, ę, į and ų with the dot above ė.',
	},
	luxembourgish: {
		id: 'lb_Latn',
		intro: 'Try Lëtzebuergesch and compare ë with the acute accent in é.',
	},
	macedonian: {
		id: 'mk_Cyrl',
		intro:
			'Compare ѓ, ќ, љ, њ and џ in Macedonian Cyrillic, especially in italics.',
	},
	maithili: {
		id: 'mai_Deva',
		intro: 'Try मैथिली to compare the height of vowel signs in Devanagari.',
	},
	malagasy: {
		id: 'mg_Latn',
		intro:
			'Try Madagasikara to compare the rhythm of repeated vowels in Malagasy.',
	},
	malayalam: {
		id: 'ml_Mlym',
		intro:
			'Try മലയാളം, പുസ്തകം and അവൻ to compare rounded forms, conjuncts and chillu letters.',
	},
	maltese: {
		id: 'mt_Latn',
		intro: 'Compare the dots above ċ, ġ and ż with the crossbar in ħ.',
	},
	maori: {
		id: 'mi_Latn',
		label: 'Māori',
		intro: 'Try te reo Māori and compare macrons across ā, ē, ī, ō and ū.',
	},
	marathi: {
		id: 'mr_Deva',
		intro:
			'Try मराठी and compare the shapes of ळ and ऱ alongside Devanagari vowel signs.',
	},
	'mongolian-cyrillic': {
		id: 'mn_Cyrl',
		label: 'Mongolian (Cyrillic)',
		intro: 'Compare ө and ү in horizontal Mongolian Cyrillic text.',
	},
	navajo: {
		id: 'nv_Latn',
		intro:
			'Try Diné Bizaad and check the spacing of ł and vowels with hooks and tone marks.',
	},
	nepali: {
		id: 'ne_Deva',
		intro:
			'Try नेपाली and compare the spacing of vowel signs along the Devanagari headline.',
	},
	'northern-sami': {
		id: 'se_Latn',
		label: 'Northern Sámi',
		intro:
			'Try Sámegiella and compare the strokes and accents in č, đ, ŋ, š, ŧ and ž.',
	},
	'norwegian-bokmal': {
		id: 'nb_Latn',
		label: 'Norwegian Bokmål',
		intro:
			'Try norsk bokmål and compare the ring over å with the shapes of æ and ø.',
	},
	'norwegian-nynorsk': {
		id: 'nn_Latn',
		intro: 'Try nynorsk and compare æ, ø and å in a longer passage.',
	},
	occitan: {
		id: 'oc_Latn',
		intro:
			'Try lenga d’òc to compare the apostrophe and grave accent in Occitan text.',
	},
	odia: {
		id: 'or_Orya',
		intro:
			'Try ଓଡ଼ିଆ and compare the rounded letter tops and placement of vowel signs.',
	},
	oromo: {
		id: 'om_Latn',
		intro:
			'Try Afaan Oromoo and compare the rhythm of doubled vowels in Latin script.',
	},
	pashto: {
		id: 'ps_Arab',
		intro: 'Compare ټ, ډ, ړ and ڼ in connected, right-to-left Pashto text.',
	},
	persian: {
		id: 'fa_Arab',
		intro:
			'Try فارسی and compare Persian ک and ی in connected, right-to-left text.',
	},
	polish: {
		id: 'pl_Latn',
		intro:
			'Compare ł, ą and ę and check that ź and ż remain distinct at small sizes.',
	},
	portuguese: {
		id: 'pt_Latn',
		intro: 'Try coração and compare the cedilla and tilde in the ending -ção.',
	},
	punjabi: {
		id: 'pa_Guru',
		intro:
			'Try ਪੰਜਾਬੀ and compare Gurmukhi vowel signs above and below the headline.',
	},
	romanian: {
		id: 'ro_Latn',
		intro:
			'Check the commas below ș and ț alongside the accents on ă, â and î.',
	},
	russian: {
		id: 'ru_Cyrl',
		intro:
			'Try дружная семья and compare the shapes of д, ж and я in upright and italic Cyrillic.',
	},
	sanskrit: {
		id: 'sa_Deva',
		intro:
			'Try संस्कृतम् and compare how Sanskrit consonant clusters form in Devanagari.',
	},
	'scottish-gaelic': {
		id: 'gd_Latn',
		intro:
			'Try Gàidhlig and compare the grave accents across à, è, ì, ò and ù.',
	},
	'serbian-cyrillic': {
		id: 'sr_Cyrl',
		label: 'Serbian (Cyrillic)',
		intro: 'Compare ђ, љ, њ, ћ and џ in upright and italic Serbian Cyrillic.',
	},
	'serbian-latin': {
		id: 'sr_Latn',
		label: 'Serbian (Latin)',
		intro: 'Try srpska latinica and compare č, ć, đ, š and ž.',
	},
	shona: {
		id: 'sn_Latn',
		intro:
			'Try chiShona and compare the spacing of sv, zv and dz in longer words.',
	},
	sicilian: {
		id: 'scn_Latn',
		intro: 'Try sicilianu and compare accented vowels at the ends of words.',
	},
	sindhi: {
		id: 'sd_Arab',
		intro:
			'Try سنڌي and compare the dot patterns of letters in Arabic-script Sindhi.',
	},
	sinhala: {
		id: 'si_Sinh',
		intro:
			'Try සිංහල and compare the curves and vowel signs around Sinhala consonants.',
	},
	slovak: {
		id: 'sk_Latn',
		intro: 'Compare the marks on ľ, ĺ, ŕ and ô in Slovak text.',
	},
	slovenian: {
		id: 'sl_Latn',
		intro:
			'Try slovenščina and check how the carons on š and č sit next to each other.',
	},
	somali: {
		id: 'so_Latn',
		intro:
			'Try Af Soomaali and compare doubled vowels and the spacing of dh, kh and sh.',
	},
	spanish: {
		id: 'es_Latn',
		intro:
			'Try ¿Qué año es? to compare inverted punctuation, accents and the tilde over ñ.',
	},
	'sundanese-latin': {
		id: 'su_Latn',
		label: 'Sundanese (Latin)',
		intro: 'Try Basa Sunda and compare é and eu in Latin-script Sundanese.',
	},
	swahili: {
		id: 'sw_Latn',
		intro:
			'Try Kiswahili and compare the spacing in ch, sh and ng’ at reading size.',
	},
	swedish: {
		id: 'sv_Latn',
		intro: 'Compare å, ä and ö in Swedish place names like Malmö and Västerås.',
	},
	tajik: {
		id: 'tg_Cyrl',
		intro: 'Try тоҷикӣ and compare the marks on ғ, ӣ, қ, ӯ, ҳ and ҷ.',
	},
	tatar: {
		id: 'tt_Cyrl',
		intro: 'Compare ә, җ, ң, ө, ү and һ in Tatar Cyrillic.',
	},
	tibetan: {
		id: 'bo_Tibt',
		intro: 'Try བོད་སྐད་ and check that stacked letters have room between lines.',
	},
	tigrinya: {
		id: 'ti_Ethi',
		intro:
			'Try ትግርኛ to compare Ethiopic letter widths and spacing in Tigrinya.',
	},
	turkish: {
		id: 'tr_Latn',
		intro:
			'Compare dotted İ and i with dotless I and ı in Turkish headings and body text.',
	},
	turkmen: {
		id: 'tk_Latn',
		intro:
			'Try Türkmençe and compare ä, ç, ň, ö, ş, ü and ý in Turkmen Latin text.',
	},
	ukrainian: {
		id: 'uk_Cyrl',
		intro: 'Try Україна and compare ґ, є, і and ї in Ukrainian Cyrillic.',
	},
	urdu: {
		id: 'ur_Arab',
		intro:
			'Try اردو پاکستان and compare how joined letters and dots sit along the line.',
	},
	uyghur: {
		id: 'ug_Arab',
		intro:
			'Try ئۇيغۇرچە and compare the joined forms of Arabic-script Uyghur vowels.',
	},
	uzbek: {
		id: 'uz_Latn',
		intro:
			'Try Oʻzbekiston and compare the spacing of oʻ and gʻ in Uzbek Latin text.',
	},
	welsh: {
		id: 'cy_Latn',
		intro:
			'Try dŵr and tŷ to check the circumflex above wide and narrow letters.',
	},
	'western-frisian': {
		id: 'fy_Latn',
		intro: 'Compare the circumflex in Frisian words like hûs and sûnens.',
	},
	wolof: {
		id: 'wo_Latn',
		intro:
			'Try Wolof text with ë, ñ and ŋ to compare their marks and descenders.',
	},
	xhosa: {
		id: 'xh_Latn',
		intro:
			'Try isiXhosa and compare the spacing around the capital X inside the word.',
	},
	yiddish: {
		id: 'yi_Hebr',
		intro:
			'Try ייִדיש and compare Hebrew letterforms and vowel marks in right-to-left text.',
	},
	yoruba: {
		id: 'yo_Latn',
		intro: 'Try Yorùbá and compare tone marks with the dots below ẹ, ọ and ṣ.',
	},
	zulu: {
		id: 'zu_Latn',
		intro:
			'Try isiZulu and compare the spacing of consonant clusters in longer words.',
	},
};
