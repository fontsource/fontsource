import { UnicodeSet } from '@ayuhito/unicode-set';
import * as css from '@ayuhito/unicode-set/css';
import { expect, it } from 'vitest';

import latin from '../../../registry/data/subsets/latin.json' with {
	type: 'json',
};
import vietnamese from '../../../registry/data/subsets/vietnamese.json' with {
	type: 'json',
};
import { latinCoverage } from './coverage.ts';

it('keeps stacked Vietnamese vowels and their canonical intermediates in Latin', () => {
	const basic = css.parse(latin.unicodeRange);
	const vowels = css.parse(vietnamese.unicodeRange);
	const [expanded, remaining] = latinCoverage(
		[
			{ subset: 'latin', codepoints: basic },
			{ subset: 'vietnamese', codepoints: vowels },
		],
		css.parse('U+0000-1EFF'),
	);
	expect(String.fromCodePoint(...expanded.codepoints.difference(basic))).toBe(
		'\u0302ẠạẤấẦầẨẩẪẫẬậẸẹẾếỀềỂểỄễỆệỌọỐốỒồỔổỖỗỘộ',
	);
	expect(css.format(remaining.codepoints.difference(vowels))).toBe(
		'U+0306, U+031B',
	);
});

it('only adds letters that the default face can already compose in canonical order', () => {
	// ê + acute (U+0341 ≡ U+0301) forms ế, but è + circumflex
	// puts the marks in the wrong order for ề.
	const [basic] = latinCoverage(
		[
			{ subset: 'latin', codepoints: new UnicodeSet('èê\u0302\u0341') },
			{ subset: 'vietnamese', codepoints: new UnicodeSet('ếề') },
		],
		css.parse('U+0000-1EFF'),
	);
	expect(css.format(basic.codepoints)).toBe(
		'U+00E8, U+00EA, U+0301-0302, U+0341, U+1EBF',
	);
});

it('only shares a stacked letter when this style supports the letter, base and mark', () => {
	const subsets = [
		{ subset: 'latin', codepoints: new UnicodeSet('åü\u0301\u0308') },
		{ subset: 'latin-ext', codepoints: new UnicodeSet('ǘǻ') },
	];
	const [upright] = latinCoverage(subsets, new UnicodeSet('åüǘ\u0301\u0308'));
	const [italic] = latinCoverage(subsets, new UnicodeSet('åüǻ\u0308'));
	expect(upright.codepoints.has(0x01d8)).toBe(true);
	expect(css.format(italic.codepoints)).toBe('U+00E5, U+00FC, U+0301, U+0308');
});

it('keeps isolates and unassigned narrow spaces in Latin without taking Mongolian spacing', () => {
	const source = css.parse('U+0041, U+202F, U+2066-2071');
	const basic = { subset: 'latin', codepoints: new UnicodeSet('A') };
	const mongolian = {
		subset: 'mongolian',
		codepoints: new UnicodeSet('\u202F'),
	};
	const [alone] = latinCoverage([basic], source);
	const [shared] = latinCoverage([basic, mongolian], source);
	expect(css.format(alone.codepoints)).toBe('U+0041, U+202F, U+2066-2069');
	expect(css.format(shared.codepoints)).toBe('U+0041, U+2066-2069');
});

it('only takes unassigned dashes for sources with Latin coverage', () => {
	const subsets = [
		{ subset: 'latin', codepoints: new UnicodeSet('A') },
		{ subset: 'hebrew', codepoints: new UnicodeSet(0x2010) },
	];
	const [regular] = latinCoverage(
		subsets,
		css.parse('U+0041, U+2010-2011, U+2605'),
	);
	const [bold] = latinCoverage(subsets, css.parse('U+2010-2012, U+2605'));
	expect(css.format(regular.codepoints)).toBe('U+0041, U+2011');
	expect(css.format(bold.codepoints)).toBe('U+0041');
});

it('prioritizes existing text coverage, then the automatic hyphen, without emptying extra', () => {
	const subsets = [
		{ subset: 'latin', codepoints: new UnicodeSet('c') },
		{ subset: 'latin-ext', codepoints: new UnicodeSet('č') },
	];
	// 40 Yaks has only these two hyphens left in extra.
	const [basic] = latinCoverage(subsets, new UnicodeSet('c\u2010\u2011'));
	expect(css.format(basic.codepoints)).toBe('U+0063, U+2010');

	const [latin, extended] = latinCoverage(
		subsets,
		new UnicodeSet('cč\u030C\u2010\u2066'),
	);
	expect(css.format(latin.codepoints)).toBe('U+0063, U+2066');
	expect(css.format(extended.codepoints)).toBe('U+010D, U+030C');
});

it('moves a mark only when it leaves a direct extra import in that style', () => {
	const subsets = [
		{ subset: 'latin', codepoints: new UnicodeSet('cÅ') },
		{ subset: 'latin-ext', codepoints: new UnicodeSet('čŮİ') },
	];
	const [, upright] = latinCoverage(
		subsets,
		new UnicodeSet('cčÅŮ\u030A\u030C'),
	);
	const [, italic] = latinCoverage(subsets, new UnicodeSet('cč\u030C'));
	expect(css.format(upright.codepoints)).toBe('U+010D, U+0130, U+016E, U+030C');
	expect(css.format(italic.codepoints)).toBe('U+010D, U+0130, U+016E');
});
