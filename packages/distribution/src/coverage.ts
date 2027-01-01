import { UnicodeSet } from '@ayuhito/unicode-set';
import * as css from '@ayuhito/unicode-set/css';
import type { FontCharacterSet } from '@fontsource-utils/core';

type Characters = ReadonlySet<string>;

function characters(points: UnicodeSet) {
	return points.values().map((point) => String.fromCodePoint(point));
}

const combiningMarks = /\p{M}/gu;
const spacingAndIsolates = css.parse('U+202F, U+2066-2069');
const dashes = css.parse('U+2010-2012');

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

// Resolve each source independently: another style may have different marks
// or a different set of characters left over for its direct extra import.
export function latinCoverage(
	selections: FontCharacterSet[],
	source: UnicodeSet,
) {
	const result = selections.map((selection) => ({ ...selection }));
	const latin = result.find(({ subset }) => subset === 'latin');
	if (!latin) {
		return selections;
	}

	const named = UnicodeSet.unionAll(
		selections.map(({ codepoints }) => codepoints),
	);
	const basic = latin.codepoints.intersection(source);
	let extra = source.difference(named);

	function extend(face: FontCharacterSet, candidates: UnicodeSet) {
		let additions = candidates;
		if (extra.size && extra.isSubsetOf(candidates)) {
			// Keep the direct extra import. Prefer leaving marks also used
			// in basic text (Å) over those needed only in Extended (č).
			const shared = extra.intersection(decompositionMarks(basic));
			additions = candidates.difference(shared.size ? shared : extra);
		}
		extra = extra.difference(additions);
		face.codepoints = face.codepoints.union(additions);
	}

	// A leading isolate in a separate face can hide its word in Chrome.
	// Don't take narrow no-break spaces from named scripts such as Mongolian.
	extend(latin, spacingAndIsolates.intersection(extra));
	const stacked = stackedLetters(
		basic,
		named.difference(basic).intersection(source),
	);
	extend(
		latin,
		compositionPrefixes(stacked)
			.intersection(named)
			.union(decompositionMarks(stacked).intersection(source)),
	);

	// Pair č and c + caron in the same face without expanding basic Latin.
	for (const id of ['vietnamese', 'latin-ext']) {
		const face = result.find(({ subset }) => subset === id);
		if (face) {
			const letters = face.codepoints
				.difference(latin.codepoints)
				.intersection(source);
			extend(
				face,
				decompositionMarks(letters)
					.intersection(source)
					.difference(latin.codepoints),
			);
		}
	}

	// Keep hyphen kerning and contextual figure dashes with letters and digits.
	// Move them last, one at a time, so the browser's automatic hyphen (U+2010)
	// wins when another dash must stay in the direct extra import.
	if (basic.size) {
		for (const point of dashes.intersection(extra)) {
			extend(latin, new UnicodeSet(point));
		}
	}
	return result;
}
