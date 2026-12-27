import * as css from '@ayuhito/unicode-set/css';
import type { RegistryFamilyDetail } from '@fontsource-utils/formats/views';
import { expect, it } from 'vitest';

import latin from '../../../../registry/data/subsets/latin.json' with {
	type: 'json',
};
import vietnamese from '../../../../registry/data/subsets/vietnamese.json' with {
	type: 'json',
};
import { packageMetadata } from '../fixtures/publication.ts';
import { effectiveSubsets } from './subsets.ts';

const subsets = {
	latin: { id: 'latin', unicodeRange: latin.unicodeRange },
	vietnamese: { id: 'vietnamese', unicodeRange: vietnamese.unicodeRange },
};
const characters = {
	type: 'subsets' as const,
	defaultSubset: 'latin',
	subsets: [
		{ id: 'latin', definition: 'latin' },
		{ id: 'vietnamese', definition: 'vietnamese' },
	],
};
const family: RegistryFamilyDetail = {
	...packageMetadata,
	provider: 'google',
	distribution: { ...packageMetadata.distribution, characters },
};

const fullCoverage = () => ['U+0000-10FFFF'];

it('keeps stacked Vietnamese vowels and their canonical intermediates in Latin', async () => {
	const originalSubsets = structuredClone(subsets);
	const result = await effectiveSubsets(family, subsets, fullCoverage);
	expect(subsets).toEqual(originalSubsets);

	const additions = (id: keyof typeof subsets) => {
		const original = css.parse(subsets[id].unicodeRange);
		const expanded = css.parse(result[id].unicodeRange);
		expect(expanded.isSupersetOf(original)).toBe(true);
		return String.fromCodePoint(...expanded.difference(original));
	};
	expect(additions('latin')).toBe('\u0302ẠạẤấẦầẨẩẪẫẬậẸẹẾếỀềỂểỄễỆệỌọỐốỒồỔổỖỗỘộ');
	expect(additions('vietnamese')).toBe('\u0306\u031B'); // breve, horn
});

it('only adds letters that the default face can already compose', async () => {
	const result = await effectiveSubsets(
		family,
		{
			// ê + acute (U+0341 ≡ U+0301) forms ế, but è + circumflex
			// puts the marks in the wrong order for ề.
			latin: { id: 'latin', unicodeRange: 'U+00E8, U+00EA, U+0302, U+0341' },
			vietnamese: { id: 'vietnamese', unicodeRange: 'U+1EBF, U+1EC1' },
		},
		fullCoverage,
	);
	expect(result.latin.unicodeRange).toBe(
		'U+00E8, U+00EA, U+0301-0302, U+0341, U+1EBF',
	);
	expect(result.vietnamese.unicodeRange).toBe('U+0300, U+1EBF, U+1EC1');
});

it('only adds marks for supported stacked letters in other subsets', async () => {
	const selection = {
		...characters,
		subsets: [
			characters.subsets[0],
			{ id: 'latin-ext', definition: 'latin-ext' },
		],
	};
	const extended = {
		...family,
		distribution: { ...family.distribution, characters: selection },
	};
	const ranges = {
		latin: {
			id: 'latin',
			unicodeRange: 'U+00E5, U+00E7, U+00FC, U+0301, U+0308',
		},
		'latin-ext': { id: 'latin-ext', unicodeRange: 'U+01D8, U+01FB, U+1E09' },
	};
	// Only one source has ǻ, and it lacks the acute accent. Neither can stack it.
	const base = 'U+00E5, U+00E7, U+00FC, U+0301, U+0308, U+030A, U+0327';
	expect(
		await effectiveSubsets(extended, ranges, () => [base, 'U+00E5, U+01FB']),
	).toEqual(ranges);

	// Both distributed sources contribute, but neither has ḉ. Leave its cedilla alone.
	const result = await effectiveSubsets(extended, ranges, () => [
		`${base}, U+01D8`,
		`${base}, U+01FB`,
	]);
	expect(result.latin.unicodeRange).toBe(
		'U+00E5, U+00E7, U+00FC, U+01D8, U+01FB, U+0301, U+0308, U+030A',
	);
	expect(result['latin-ext']).toEqual(ranges['latin-ext']);
});

it('keeps a supported Vietnamese breve out of extra even without a Latin overlap', async () => {
	const result = await effectiveSubsets(family, subsets, () => [
		'U+0061, U+0103, U+0306',
	]);
	expect(result.latin).toEqual(subsets.latin);
	const added = css
		.parse(result.vietnamese.unicodeRange)
		.difference(css.parse(subsets.vietnamese.unicodeRange));
	expect(css.format(added)).toBe('U+0306');
});

it('leaves custom, sliced and non-Latin-default selections alone', async () => {
	expect(
		await effectiveSubsets(
			{ ...family, provider: 'fontsource' },
			subsets,
			fullCoverage,
		),
	).toEqual(subsets);
	for (const selection of [
		{ ...characters, defaultSubset: 'vietnamese' },
		{ ...characters, slicing: 'japanese-web', slicingSubset: 'japanese' },
		{
			...characters,
			subsets: [{ id: 'latin', definition: 'custom' }, characters.subsets[1]],
		},
	]) {
		const distribution = { ...family.distribution, characters: selection };
		expect(
			await effectiveSubsets(
				{ ...family, distribution },
				subsets,
				fullCoverage,
			),
		).toEqual(subsets);
	}
});
