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

it('keeps stacked Vietnamese vowels and their canonical intermediates in Latin', () => {
	const originalSubsets = structuredClone(subsets);
	const result = effectiveSubsets(family, subsets);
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

it('only adds vowels that the default face can already compose', () => {
	const result = effectiveSubsets(family, {
		// ê + acute (U+0341 ≡ U+0301) forms ế, but è + circumflex
		// puts the marks in the wrong order for ề.
		latin: { id: 'latin', unicodeRange: 'U+00E8, U+00EA, U+0302, U+0341' },
		vietnamese: { id: 'vietnamese', unicodeRange: 'U+1EBF, U+1EC1' },
	});
	expect(result.latin.unicodeRange).toBe(
		'U+00E8, U+00EA, U+0301-0302, U+0341, U+1EBF',
	);
	expect(result.vietnamese.unicodeRange).toBe('U+0300, U+1EBF, U+1EC1');
});

it('leaves custom, sliced and non-Latin-default selections alone', () => {
	expect(
		effectiveSubsets({ ...family, provider: 'fontsource' }, subsets),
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
		expect(effectiveSubsets({ ...family, distribution }, subsets)).toEqual(
			subsets,
		);
	}
});
