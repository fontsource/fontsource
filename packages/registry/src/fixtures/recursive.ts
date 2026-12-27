import { loadVariableFontFixture } from '@fontsource-utils/font-fixtures';
import { sha256 as digest } from '@fontsource-utils/formats/content';

import { fixtureSource, packageMetadata } from './publication.ts';

// One real variable source, a static instance and a variable bundle over the same digits.
export function recursiveFixture() {
	const source = loadVariableFontFixture();
	const sha256 = digest(source);
	const family = {
		...structuredClone(packageMetadata),
		id: 'recursive',
		family: 'Recursive',
		previewSource: sha256,
		sources: [
			{
				...fixtureSource('Recursive.ttf', sha256, source.byteLength),
				type: 'variable',
				weight: { min: 300, max: 1000, default: 300 },
				axes: [{ tag: 'wght', min: 300, max: 1000, default: 300 }],
			},
		],
		distribution: {
			static: [{ weight: 400, style: 'normal', source: sha256 }],
			variable: [{ axisKey: 'wght', style: 'normal', source: sha256 }],
			characters: {
				type: 'subsets',
				defaultSubset: 'latin',
				subsets: [{ id: 'latin', definition: 'latin' }],
			},
		},
	};
	const snapshot = {
		revision: 'a'.repeat(40),
		families: [family],
		subsets: { latin: { id: 'latin', unicodeRange: 'U+0030-0039' } },
	};
	return { source, sha256, snapshot };
}

// Use numbered slices with a gap, as in published CJK fonts.
export function slicedRecursiveFixture() {
	const { source, snapshot } = recursiveFixture();
	const { characters } = snapshot.families[0].distribution;
	Object.assign(characters, { slicing: 'digits', slicingSubset: 'latin' });
	const digits = {
		id: 'digits',
		ranges: [],
		slices: [
			{ id: '7', ranges: [['30', '34']] },
			{ id: '12', ranges: [['35', '39']] },
		],
	};
	return {
		source,
		snapshot: { ...snapshot, subsets: { ...snapshot.subsets, digits } },
	};
}
