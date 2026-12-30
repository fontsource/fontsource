import { UnicodeSet } from '@ayuhito/unicode-set';
import * as css from '@ayuhito/unicode-set/css';
import type {
	GetFamilyResponse,
	GetSourceCapabilitiesResponse,
	ListLanguagesResponse,
} from '@fontsource-utils/api';
import { featureMetadata } from '@glypht/bundler-utils/feature-metadata.js';

import { formatFontLabel } from './font-labels.ts';

type RegistrySource = GetFamilyResponse['sources'][number] & {
	downloadUrl: string;
};
type RegistryFamily = Omit<GetFamilyResponse, 'sources'> & {
	sources: RegistrySource[];
};
type RegistryFamilyKind = 'text' | 'symbols';

const maxUnicodeCodepoint = 0x10ffff;
const isUnicodeScalarValue = (value: number) =>
	Number.isInteger(value) &&
	value >= 0 &&
	value <= maxUnicodeCodepoint &&
	!(value >= 0xd800 && value <= 0xdfff);
const getUnicodeCharacter = (value: number) =>
	isUnicodeScalarValue(value) ? String.fromCodePoint(value) : undefined;

export function familyReplacements(registry: RegistryFamily) {
	return (
		registry.deprecation?.replacements ??
		(registry.replacedBy
			? [
					{
						id: registry.replacedBy,
						family: formatFontLabel(registry.replacedBy),
					},
				]
			: [])
	);
}

const usesNameLigatures = (registry: RegistryFamily) =>
	registry.symbols?.inputModes.includes('name-ligature') ?? false;

const getRegistryFamilyKind = (
	registry: RegistryFamily,
): RegistryFamilyKind => {
	if (registry.symbols) {
		return 'symbols';
	}
	return 'text';
};

const getRegistryContent = (registry: RegistryFamily) => {
	const entries = Object.entries(registry.content ?? {});
	return (
		entries.find(([locale]) => locale.toLowerCase().startsWith('en'))?.[1] ??
		entries[0]?.[1]
	);
};

const selectRegistryFamilyLanguages = (
	registry: RegistryFamily,
	languages: ListLanguagesResponse,
) => {
	const familyLanguageIds = new Set(registry.languages);
	const familyLanguages = languages.filter((language) =>
		familyLanguageIds.has(language.id),
	);
	const primaryLanguage = familyLanguages.find(
		(language) => language.id === registry.primaryLanguage,
	);
	const orderedLanguages = primaryLanguage
		? [
				primaryLanguage,
				...familyLanguages.filter(
					(language) => language.id !== primaryLanguage.id,
				),
			]
		: familyLanguages;

	return orderedLanguages;
};

export type CharacterCoverage =
	| Pick<GetSourceCapabilitiesResponse, 'unicodeRange'>
	| { coverage: UnicodeSet };

export function getCharacterCoverage(source: CharacterCoverage): UnicodeSet {
	if ('coverage' in source) {
		return source.coverage;
	}
	const { unicodeRange } = source;
	try {
		if (!unicodeRange.includes('?')) {
			return css.parse(unicodeRange);
		}
	} catch {
		// Recover exact entries from malformed historical records.
	}
	return UnicodeSet.unionAll(
		unicodeRange.split(',').flatMap((token) => {
			if (token.includes('?')) {
				return [];
			}
			try {
				return [css.parse(token.trim())];
			} catch {
				return [];
			}
		}),
	);
}

// Variation selectors modify the preceding glyph, not standalone cmap entries.
const isBrowsableCharacter = (character: string) =>
	!/^[\p{Cc}\p{Cf}\p{Cs}\p{Cn}\p{Z}\p{Variation_Selector}]$/u.test(character);

const isRegistryTextSupported = (value: string, coverage: UnicodeSet) => {
	for (const character of value) {
		if (
			isBrowsableCharacter(character) &&
			!coverage.has(character.codePointAt(0) ?? 0)
		) {
			return false;
		}
	}
	return true;
};

const isLanguageSampleSupported = (
	{ sampleText }: ListLanguagesResponse[number],
	coverage: UnicodeSet,
) => {
	const short = sampleText?.short.trim();
	// Every mode can use the short specimen if the paragraph has missing glyphs.
	return Boolean(short && isRegistryTextSupported(short, coverage));
};

type RegistryCharacterGroups = Record<
	'all' | 'letters' | 'marks' | 'numbers' | 'punctuation' | 'symbols',
	string[]
>;

const getRegistryCharacterGroups = (
	coverage: UnicodeSet,
): RegistryCharacterGroups => {
	const groups: RegistryCharacterGroups = {
		all: [],
		letters: [],
		marks: [],
		numbers: [],
		punctuation: [],
		symbols: [],
	};
	for (const codepoint of coverage) {
		const character = getUnicodeCharacter(codepoint);
		if (!character) {
			continue;
		}
		if (!isBrowsableCharacter(character)) {
			continue;
		}
		groups.all.push(character);
		if (/^\p{L}$/u.test(character)) {
			groups.letters.push(character);
		} else if (/^\p{M}$/u.test(character)) {
			groups.marks.push(character);
		} else if (/^\p{N}$/u.test(character)) {
			groups.numbers.push(character);
		} else if (/^\p{P}$/u.test(character)) {
			groups.punctuation.push(character);
		} else if (/^[\p{S}\p{Co}]$/u.test(character)) {
			groups.symbols.push(character);
		}
	}

	return groups;
};

const getRegistrySourcePreviewStyle = (source?: RegistrySource) => {
	if (!source) {
		return {};
	}

	return {
		fontStyle: source.declaredVariant?.style ?? source.style,
		fontWeight:
			source.declaredVariant?.weight ??
			(typeof source.weight === 'number'
				? source.weight
				: source.weight.default),
	};
};

export const visibleCharacter = (character: string) =>
	/^\p{M}+$/u.test(character) ? `◌${character}` : character;

const findUnmappedCharacters = (
	value: string,
	coverage: UnicodeSet,
): string[] => {
	return [...new Set(value)].filter(
		(character) =>
			isBrowsableCharacter(character) &&
			!coverage.has(character.codePointAt(0) ?? 0),
	);
};

const getSupportedPreviewFallback = (
	preferredText: string,
	coverage?: UnicodeSet,
) => {
	if (!coverage || isRegistryTextSupported(preferredText, coverage)) {
		return preferredText;
	}
	const { letters, numbers, symbols, punctuation, all } =
		getRegistryCharacterGroups(coverage);
	const mappedCharacters = [letters, numbers, symbols, punctuation, all].find(
		(group) => group.length,
	);
	return mappedCharacters?.slice(0, 12).join('') || preferredText;
};

const featureDescriptions: Record<string, string> = {
	aalt: 'Makes every alternate form in the font available for selection.',
	abvf: 'Places part of a split vowel above the base letter.',
	abvm: 'Places marks above the letters they belong to.',
	abvs: 'Combines a letter and the mark above it into one glyph.',
	afrc: 'Builds alternative fraction forms from ordinary numbers.',
	akhn: 'Joins specific letter sequences regardless of nearby letters.',
	blwf: 'Uses a consonant form that fits below another consonant.',
	blwm: 'Places marks below the letters they belong to.',
	blws: 'Combines a letter and the form below it into one glyph.',
	c2pc: 'Turns capitals into petite capitals, smaller than small caps.',
	c2sc: 'Replaces capital letters with forms designed to match small capitals.',
	calt: 'Chooses alternate forms that work better beside the surrounding letters.',
	case: 'Adjusts punctuation and symbols to align with capital letters.',
	ccmp: 'Builds or separates glyphs so letters and marks shape correctly.',
	chws: 'Tightens spacing between adjacent full-width marks.',
	cjct: 'Joins consonants into a single form in Indic scripts.',
	clig: 'Uses ligatures that are helpful only in specific letter sequences.',
	cpsp: 'Adds spacing designed specifically for all-capital text.',
	cswh: 'Adds decorative strokes where surrounding letters allow.',
	curs: 'Aligns strokes so cursive letters connect smoothly.',
	dist: 'Adjusts the distance between glyphs to prevent collisions.',
	dlig: 'Enables optional ligatures chosen for style rather than readability.',
	dnom: 'Uses denominator figures designed for fractions.',
	dtls: 'Removes the dot from i or j to make room for a math accent.',
	expt: 'Uses alternate Japanese forms chosen for fine typography.',
	fin2: 'Shapes final Syriac Alaph after non-joining letters such as He.',
	fin3: 'Shapes final Alaph after Dalath, Rish or dotless Dalath-Rish.',
	fina: 'Shapes the last letter in a connected sequence.',
	flac: 'Flattens accents above tall symbols in math formulas.',
	frac: 'Builds diagonal fractions from ordinary numbers.',
	fwid: 'Replaces characters with forms that occupy a full typographic width.',
	half: 'Uses shortened consonants in Indic letter combinations.',
	haln: 'Shows a consonant with a visible vowel-cancelling mark.',
	halt: 'Uses alternate half-width spacing while preserving the character form.',
	hist: 'Replaces modern forms with historically appropriate alternatives.',
	hkna: 'Uses kana shapes designed for horizontal text.',
	hlig: 'Joins letters in combinations found in historical printing.',
	hojo: 'Uses Japanese kanji forms from the JIS X 0212 standard.',
	hwid: 'Replaces characters with forms that occupy half a typographic width.',
	init: 'Shapes the first letter in a connected sequence.',
	isol: 'Uses the standalone form of an unconnected letter.',
	ital: 'Switches upright letters to italic forms in the same font.',
	jalt: 'Uses wider or narrower forms to fill a justified line.',
	jp04: 'Uses Japanese character forms from the 2004 JIS standard.',
	jp78: 'Uses glyph forms defined by the JIS X 0208-1978 standard.',
	jp83: 'Uses glyph forms defined by the JIS X 0208-1983 standard.',
	jp90: 'Uses glyph forms defined by the JIS X 0208-1990 standard.',
	kern: 'Fine-tunes the space between specific pairs of characters.',
	liga: 'Replaces common letter sequences with standard ligatures.',
	ljmo: 'Shapes the opening consonant in a Hangul syllable.',
	lnum: 'Uses figures that align with the height of capital letters.',
	locl: 'Uses character forms appropriate to the selected language or region.',
	ltrm: 'Mirrors characters for left-to-right text.',
	mark: 'Positions combining marks relative to their base characters.',
	med2: 'Shapes Alaph after a joining letter inside a Syriac word.',
	medi: 'Shapes a letter that joins its neighbors on both sides.',
	mgrk: 'Uses Greek letterforms designed for mathematical notation.',
	mkmk: 'Positions combining marks relative to other marks.',
	nalt: 'Offers forms such as circled or boxed numbers.',
	nlck: 'Uses Kanji forms defined by Japan’s National Language Council.',
	nukt: 'Combines an Indic letter with its nukta dot.',
	numr: 'Uses numerator figures designed for fractions.',
	onum: 'Uses figures with varied heights that sit naturally in body text.',
	ordn: 'Uses letterforms designed for ordinal numbers.',
	ornm: 'Replaces selected characters with decorative symbols.',
	palt: 'Adjusts glyph widths and spacing for proportionally set text.',
	pcap: 'Turns lowercase letters into petite capitals.',
	pnum: 'Uses figures with widths that follow each digit’s shape.',
	pref: 'Uses a consonant form that appears before the base letter.',
	pres: 'Shapes letter groups and vowel signs before the base letter.',
	pstf: 'Uses a consonant form that appears after the base letter.',
	psts: 'Combines a base letter and a following form into one glyph.',
	pwid: 'Replaces full-width characters with proportional-width forms.',
	qwid: 'Fits four characters into one full-width space.',
	rclt: 'Uses forms required by the surrounding letters.',
	rkrf: 'Joins a consonant with a following Ra in Indic scripts.',
	rlig: 'Applies ligatures required for correct script shaping.',
	rphf: 'Shapes an initial Ra as a mark on the rest of the syllable.',
	rtbd: 'Aligns the visible edges of letters along the right margin.',
	rtla: 'Uses alternate shapes for right-to-left text.',
	rtlm: 'Mirrors characters for right-to-left text.',
	ruby: 'Uses compact glyph forms designed for ruby annotations.',
	rvrn: 'Selects alternate forms required at specific variable-font settings.',
	salt: 'Offers stylistic alternatives for selected characters.',
	sinf: 'Uses lowered figures and letters designed for scientific notation.',
	size: 'Indicates the text sizes this font was designed for.',
	smcp: 'Replaces lowercase letters with small capitals.',
	smpl: 'Uses simplified forms of Chinese or Japanese characters.',
	ssty: 'Adapts math symbols for subscripts and superscripts.',
	stch: 'Splits a mark into pieces so it can stretch across letters.',
	subs: 'Uses glyphs designed to sit below the text baseline.',
	sups: 'Uses glyphs designed to sit above the text baseline.',
	swsh: 'Adds decorative flourishes to letters.',
	titl: 'Uses letterforms designed for large display and title settings.',
	tjmo: 'Shapes the closing consonant in a Hangul syllable.',
	tnum: 'Uses equal-width figures that align in tables and columns.',
	trad: 'Uses traditional forms of Chinese or Japanese characters.',
	twid: 'Fits three characters into one full-width space.',
	unic: 'Mixes lowercase and small capitals into a single alphabet.',
	vatu: 'Joins a consonant with a smaller consonant below it.',
	vchw: 'Tightens spacing between full-height marks in vertical text.',
	vert: 'Uses alternate glyph forms designed for vertical text.',
	vhal: 'Adjusts vertical metrics for compact vertical text.',
	vjmo: 'Shapes the vowel in a Hangul syllable.',
	vkna: 'Uses kana shapes designed for vertical text.',
	vkrn: 'Fine-tunes vertical spacing between specific character pairs.',
	vpal: 'Adjusts vertical metrics for proportionally spaced glyphs.',
	vrt2: 'Rotates or substitutes glyphs as required in vertical writing.',
	zero: 'Distinguishes zero from the letter O, commonly with a slash.',
};

// Prefer the shorter or more explicit labels used in the inspector.
const featureLabels: Record<string, string> = {
	ccmp: 'Glyph Composition',
	fwid: 'Full-width Forms',
	hwid: 'Half-width Forms',
	jp78: 'JIS 1978 Forms',
	jp83: 'JIS 1983 Forms',
	jp90: 'JIS 1990 Forms',
	titl: 'Titling Alternates',
	vert: 'Vertical Writing Forms',
	vhal: 'Vertical Alternate Half Metrics',
	vpal: 'Proportional Vertical Metrics',
	vrt2: 'Vertical Rotation Forms',
};

export const enabledByDefaultFeatureTags = new Set([
	'calt',
	'clig',
	'kern',
	'liga',
]);
const excludedFeatureTags = new Set([
	'ccmp',
	'locl',
	'mark',
	'mkmk',
	'rlig',
	'rvrn',
]);

type FeatureSource = Pick<GetSourceCapabilitiesResponse, 'features'>;

export const getOpenTypeTags = ({ features }: FeatureSource) =>
	[...new Set([...features.gsub, ...features.gpos])].sort();

// Required shaping features are part of the font but not preview switches.
export const getPreviewFeatureTags = (source?: FeatureSource) =>
	source
		? getOpenTypeTags(source).filter((tag) => !excludedFeatureTags.has(tag))
		: [];

const getOpenTypeFeatureName = (tag: string) =>
	featureLabels[tag] ?? featureMetadata(tag).name ?? tag.toUpperCase();

const getOpenTypeFeatureDescription = (tag: string) => {
	if (/^ss\d{2}$/.test(tag)) {
		return 'Activates a coordinated set of alternate character designs.';
	}
	if (/^cv\d{2}$/.test(tag)) {
		return 'Offers an alternate design for one or more specific characters.';
	}
	return featureDescriptions[tag] ?? '';
};

export type { RegistryFamily, RegistrySource };
export {
	findUnmappedCharacters,
	getOpenTypeFeatureDescription,
	getOpenTypeFeatureName,
	getRegistryCharacterGroups,
	getRegistryContent,
	getRegistryFamilyKind,
	getRegistrySourcePreviewStyle,
	getSupportedPreviewFallback,
	getUnicodeCharacter,
	isLanguageSampleSupported,
	isRegistryTextSupported,
	selectRegistryFamilyLanguages,
	usesNameLigatures,
};
