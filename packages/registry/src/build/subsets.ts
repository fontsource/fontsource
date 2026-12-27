import { UnicodeSet } from '@ayuhito/unicode-set';
import * as css from '@ayuhito/unicode-set/css';
import type { RegistryFamilyDetail } from '@fontsource-utils/formats/views';

import type { BuildInputs } from './inputs.ts';

type Characters = ReadonlySet<string>;

function characters(points: UnicodeSet) {
	return points.values().map((point) => String.fromCodePoint(point));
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

// Latin wins overlaps. If it has ê or å and the acute accent but not ế
// or ǻ, a browser can stack the marks instead of using the designed glyph.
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

function stackedLetters(latin: UnicodeSet, candidates: UnicodeSet) {
	const available = new Set(
		characters(latin).map((letter) => letter.normalize('NFC')),
	);
	const stacked = characters(candidates).filter((letter) =>
		canStackInLatin(available, letter.normalize('NFD')),
	);
	return new UnicodeSet(stacked.toArray().join(''));
}

// The intermediate letter can change when Unicode reorders the marks.
// For ê + dot below, the canonical path is e → ẹ → ệ.
function compositionPrefixes(letters: UnicodeSet) {
	let prefixes = '';
	for (const letter of characters(letters)) {
		let prefix = '';
		for (const part of letter.normalize('NFD')) {
			prefix += part;
			prefixes += prefix.normalize('NFC');
		}
	}
	return new UnicodeSet(prefixes);
}

function decompositionMarks(letters: UnicodeSet) {
	const decomposed = characters(letters).toArray().join('').normalize('NFD');
	return new UnicodeSet(decomposed.match(combiningMarks)?.join(''));
}

export async function effectiveSubsets(
	family: RegistryFamilyDetail,
	subsets: BuildInputs['subsets'],
	loadCoverage: () => string[] | Promise<string[]>,
): Promise<BuildInputs['subsets']> {
	if (!subsets.latin || !usesStandardLatin(family)) {
		return subsets;
	}

	const latin = css.parse(subsets.latin.unicodeRange);
	const siblings = UnicodeSet.unionAll(
		Object.values(subsets)
			.filter(({ id }) => id !== 'latin')
			.map(({ unicodeRange }) => css.parse(unicodeRange)),
	);
	const candidates = stackedLetters(latin, siblings.difference(latin));
	if (!candidates.size && !subsets.vietnamese) {
		return subsets;
	}

	// A single source must contain the letter, accented base and mark.
	// Combining coverage first could manufacture a match across styles.
	const sources = (await loadCoverage()).map((range) => css.parse(range));
	const supported = UnicodeSet.unionAll(
		sources.map((source) =>
			stackedLetters(
				latin.intersection(source),
				candidates.intersection(source),
			),
		),
	);
	const prefixes = compositionPrefixes(supported).intersection(siblings);
	const expanded = latin.union(prefixes).union(decompositionMarks(supported));
	const result = { ...subsets };
	if (!expanded.equals(latin)) {
		result.latin = { ...subsets.latin, unicodeRange: css.format(expanded) };
	}

	// Even without a Latin overlap, keep the remaining Vietnamese marks
	// with their letters so a breve or horn doesn't fetch the "extra" face.
	if (subsets.vietnamese) {
		const vietnamese = css.parse(subsets.vietnamese.unicodeRange);
		const coverage = UnicodeSet.unionAll(sources);
		const marks = decompositionMarks(vietnamese.intersection(coverage));
		const remaining = marks.intersection(coverage).difference(expanded);
		if (!remaining.isSubsetOf(vietnamese)) {
			result.vietnamese = {
				...subsets.vietnamese,
				unicodeRange: css.format(vietnamese.union(remaining)),
			};
		}
	}
	return result;
}
