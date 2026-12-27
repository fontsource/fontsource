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

const combiningMarks = /\p{M}/gu;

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
function canStackInLatin(latin: Characters, decomposed: string) {
	const marks = decomposed.match(combiningMarks);
	if (!marks || marks.length < 2) {
		return false;
	}

	return marks.some((mark) => {
		if (!latin.has(mark)) {
			return false;
		}
		const base = decomposed.replace(mark, '').normalize('NFC');
		// Removing a mark is only valid if adding it back preserves the vowel.
		return latin.has(base) && (base + mark).normalize('NFD') === decomposed;
	});
}

// The intermediate vowel can change when Unicode reorders the marks.
// For ê + dot below, the canonical path is e → ẹ → ệ.
function latinCompositions(latin: Characters, vietnamese: Characters) {
	const available = new Set(
		latin.values().map((character) => character.normalize('NFC')),
	);
	const prefixes = new Set<string>();
	for (const vowel of vietnamese.difference(latin)) {
		const decomposed = vowel.normalize('NFD');
		if (!canStackInLatin(available, decomposed)) {
			continue;
		}

		let prefix = '';
		for (const part of decomposed) {
			prefix += part;
			prefixes.add(prefix.normalize('NFC'));
		}
	}
	return prefixes.intersection(vietnamese);
}

function decompositionMarks(characters: Characters) {
	const decomposed = [...characters].join('').normalize('NFD');
	return new Set(decomposed.match(combiningMarks));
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

	const forms = latinCompositions(latin, vietnamese);
	const expandedLatin = latin.union(forms).union(decompositionMarks(forms));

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
