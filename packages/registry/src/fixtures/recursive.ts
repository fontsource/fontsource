import { loadVariableFontFixture } from '@fontsource-utils/font-fixtures';
import { sha256 as digest } from '@fontsource-utils/formats/content';

import { fixtureSource, packageMetadata } from './publication.ts';

// One real variable source, a static instance and a variable bundle over the same digits.
export function recursiveFixture(source = loadVariableFontFixture()) {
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

// Model Noto Sans JP with glyphs in Recursive: spaces overlap all three
// subsets, and punctuation also overlaps a numbered slice.
export function slicedRecursiveFixture() {
	const { source, snapshot, sha256 } = recursiveFixture();
	const { characters } = snapshot.families[0].distribution;
	Object.assign(characters, {
		subsets: ['japanese', 'latin', 'vietnamese'].map((id) => ({
			id,
			definition: id,
		})),
		slicing: 'japanese-web',
		slicingSubset: 'japanese',
	});
	const subsets = {
		japanese: { id: 'japanese', unicodeRange: 'U+0020, U+0030-0039, U+2019' },
		latin: { id: 'latin', unicodeRange: 'U+0020-007E, U+2019' },
		vietnamese: { id: 'vietnamese', unicodeRange: 'U+0020, U+00C0' },
		'japanese-web': {
			id: 'japanese-web',
			unicodeRange: '',
			slices: [
				{ id: '7', unicodeRange: 'U+0020, U+0030-0034' },
				{ id: '12', unicodeRange: 'U+0035-0039, U+2019' },
			],
		},
	};
	return { source, sha256, snapshot: { ...snapshot, subsets } };
}
