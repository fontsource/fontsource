import { UnicodeSet } from '@ayuhito/unicode-set';
import * as css from '@ayuhito/unicode-set/css';
import type { RegistryFamilyDetail } from '@fontsource-utils/formats/views';

import type { BuildInputs } from './inputs.ts';

type Characters = ReadonlySet<string>;

function parseCharacters(range: string) {
	const points = css.parse(range).values();
	return new Set(points.map((point) => String.fromCodePoint(point)));
}

function formatCharacters(characters: Characters) {
	return css.format(new UnicodeSet([...characters].join('')));
}

const isMark = (character: string) => /\p{M}/u.test(character);
const isPrecomposed = (letter: string) => letter.normalize('NFD') !== letter;

function usesStandardLatin(family: RegistryFamilyDetail) {
	const { characters } = family.distribution;
	return (
		family.provider === 'google' &&
		!family.symbols &&
		characters.type === 'subsets' &&
		!characters.slicing &&
		characters.defaultSubset === 'latin' &&
		characters.subsets.every(({ id, definition }) => id === definition)
	);
}

// Latin wins overlaps. If it has ê and the acute accent but not ế,
// a browser can stack the marks instead of using the designed glyph.
function stackedVowels(latin: Characters, vietnamese: Characters) {
	const accented = [...latin].filter(isPrecomposed);
	const marks = [...latin].filter(isMark);
	const vowels = new Set<string>();
	for (const base of accented) {
		for (const mark of marks) {
			const vowel = (base + mark).normalize('NFC');
			if (vietnamese.has(vowel) && !latin.has(vowel)) {
				vowels.add(vowel);
			}
		}
	}
	return vowels;
}

// The intermediate vowel can change when Unicode reorders the marks.
// For ê + dot below, the canonical path is e → ẹ → ệ.
function compositionPrefixes(vowels: Characters) {
	const prefixes = new Set<string>();
	for (const vowel of vowels) {
		let prefix = '';
		for (const part of vowel.normalize('NFD')) {
			prefix += part;
			prefixes.add(prefix.normalize('NFC'));
		}
	}
	return prefixes;
}

function decompositionMarks(characters: Characters) {
	const decomposed = [...characters].join('').normalize('NFD');
	return new Set([...decomposed].filter(isMark));
}

export function effectiveSubsets(
	family: RegistryFamilyDetail,
	subsets: BuildInputs['subsets'],
) {
	if (!subsets.latin || !subsets.vietnamese || !usesStandardLatin(family)) {
		return subsets;
	}

	const latin = parseCharacters(subsets.latin.unicodeRange);
	const vietnamese = parseCharacters(subsets.vietnamese.unicodeRange);

	const stacked = stackedVowels(latin, vietnamese);
	const forms = compositionPrefixes(stacked).intersection(vietnamese);
	const expandedLatin = latin.union(forms).union(decompositionMarks(stacked));

	// Avoid fetching the entire "extra" face for a single combining mark.
	const remainingMarks =
		decompositionMarks(vietnamese).difference(expandedLatin);
	const expandedVietnamese = vietnamese.union(remainingMarks);

	return {
		...subsets,
		latin: { ...subsets.latin, unicodeRange: formatCharacters(expandedLatin) },
		vietnamese: {
			...subsets.vietnamese,
			unicodeRange: formatCharacters(expandedVietnamese),
		},
	};
}
