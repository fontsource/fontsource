import type {
	GetRegistryFamilyResponse,
	GetRegistrySourceCapabilitiesResponse,
	ListRegistryLanguagesResponse,
} from '@fontsource-utils/api';
import type { FontInspection } from '@fontsource-utils/core';
import { featureMetadata } from '@glypht/bundler-utils/feature-metadata.js';

type RegistryFamily = GetRegistryFamilyResponse;
type RegistrySource = RegistryFamily['sources'][number];
type UnicodeRange = readonly [number, number];
type RegistryFamilyKind = 'text' | 'symbols';

export const formatCodepoint = (point: number) =>
	`U+${point.toString(16).toUpperCase().padStart(4, '0')}`;

const maxUnicodeCodepoint = 0x10ffff;
const isUnicodeScalarValue = (value: number) =>
	Number.isInteger(value) &&
	value >= 0 &&
	value <= maxUnicodeCodepoint &&
	!(value >= 0xd800 && value <= 0xdfff);
const getUnicodeCharacter = (value: number) =>
	isUnicodeScalarValue(value) ? String.fromCodePoint(value) : undefined;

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
	languages: ListRegistryLanguagesResponse,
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

const parseRegistryUnicodeRange = (value: string): UnicodeRange[] =>
	value.split(',').flatMap((range) => {
		const match = /^U\+([\dA-F]{1,6})(?:-([\dA-F]{1,6}))?$/iu.exec(
			range.trim(),
		);
		if (!match) {
			return [];
		}

		const start = Number.parseInt(match[1] ?? '', 16);
		const end = Number.parseInt(match[2] ?? match[1] ?? '', 16);
		if (start > end || start < 0 || end > maxUnicodeCodepoint) {
			return [];
		}
		return [[start, end] as const];
	});

const includesCodepoint = (ranges: readonly UnicodeRange[], value: number) => {
	let lower = 0;
	let upper = ranges.length - 1;

	while (lower <= upper) {
		const middle = Math.floor((lower + upper) / 2);
		const range = ranges[middle];
		if (!range) {
			return false;
		}
		if (value < range[0]) {
			upper = middle - 1;
		} else if (value > range[1]) {
			lower = middle + 1;
		} else {
			return true;
		}
	}

	return false;
};

export type CharacterCoverage =
	| Pick<GetRegistrySourceCapabilitiesResponse, 'unicodeRange'>
	| Pick<FontInspection, 'unicodeRanges'>;

function coverageRanges(source: CharacterCoverage): UnicodeRange[] {
	const ranges =
		'unicodeRange' in source
			? parseRegistryUnicodeRange(source.unicodeRange)
			: source.unicodeRanges.map(
					(range): UnicodeRange =>
						typeof range === 'number' ? [range, range] : range,
				);

	// Binary search and glyph enumeration both need disjoint ranges.
	const merged: UnicodeRange[] = [];
	for (const range of ranges.sort((a, b) => a[0] - b[0])) {
		const last = merged.at(-1);
		if (last && range[0] <= last[1]) {
			merged[merged.length - 1] = [last[0], Math.max(last[1], range[1])];
		} else {
			merged.push(range);
		}
	}
	return merged;
}

const createRegistryCodepointMatcher = (source: CharacterCoverage) => {
	const ranges = coverageRanges(source);
	return (value: number) => includesCodepoint(ranges, value);
};

const isBrowsableCharacter = (character: string) =>
	!/^[\p{Cc}\p{Cf}\p{Cs}\p{Cn}\p{Z}]$/u.test(character);

const isRegistryTextSupported = (
	value: string,
	supportsCodepoint: (value: number) => boolean,
) => {
	for (const character of value) {
		if (
			isBrowsableCharacter(character) &&
			!supportsCodepoint(character.codePointAt(0) ?? 0)
		) {
			return false;
		}
	}
	return true;
};

const isLanguageSampleSupported = (
	{ sampleText }: ListRegistryLanguagesResponse[number],
	supportsCodepoint: (value: number) => boolean,
) => {
	const short = sampleText?.short.trim();
	// Every mode can use the short specimen if the paragraph has missing glyphs.
	return Boolean(short && isRegistryTextSupported(short, supportsCodepoint));
};

type RegistryCharacterGroups = Record<
	'all' | 'letters' | 'marks' | 'numbers' | 'punctuation' | 'symbols',
	string[]
>;

const getRegistryCharacterGroups = (
	capabilities?: CharacterCoverage,
): RegistryCharacterGroups | undefined => {
	if (!capabilities) {
		return;
	}

	const groups: RegistryCharacterGroups = {
		all: [],
		letters: [],
		marks: [],
		numbers: [],
		punctuation: [],
		symbols: [],
	};
	for (const [start, end] of coverageRanges(capabilities)) {
		for (let codepoint = start; codepoint <= end; codepoint += 1) {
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
	capabilities?: CharacterCoverage,
	supportsCodepoint?: (value: number) => boolean,
): string[] => {
	if (!capabilities) {
		return [];
	}
	const isMapped =
		supportsCodepoint ?? createRegistryCodepointMatcher(capabilities);

	return [...new Set(value)].filter(
		(character) =>
			isBrowsableCharacter(character) &&
			!isMapped(character.codePointAt(0) ?? 0),
	);
};

const getSupportedPreviewFallback = (
	preferredText: string,
	capabilities?: GetRegistrySourceCapabilitiesResponse,
) => {
	if (!capabilities) {
		return preferredText;
	}
	if (findUnmappedCharacters(preferredText, capabilities).length === 0) {
		return preferredText;
	}

	const groups = getRegistryCharacterGroups(capabilities);
	const mappedCharacters = groups?.letters.length
		? groups.letters
		: groups?.numbers.length
			? groups.numbers
			: groups?.symbols.length
				? groups.symbols
				: groups?.punctuation.length
					? groups.punctuation
					: groups?.all;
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

type FeatureSource = Pick<GetRegistrySourceCapabilitiesResponse, 'features'>;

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
	createRegistryCodepointMatcher,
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
