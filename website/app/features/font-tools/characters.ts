import { UnicodeSet } from '@ayuhito/unicode-set';
import * as css from '@ayuhito/unicode-set/css';

import { subsetToLanguage } from '@/utils/language/subsets';
import { type CharacterSelection, characterSelectionError } from './model';
import { textCodepoints } from './utils';

// Unicode controls, format characters and separators (Cc, Cf, Z). The test
// checks this compact list against the runtime's Unicode properties.
export const nonVisible = css.parse(
	'U+0000-0020, U+007F-00A0, U+00AD, U+0600-0605, U+061C, U+06DD, U+070F, U+0890-0891, U+08E2, U+1680, U+180E, U+2000-200F, U+2028-202F, U+205F-2064, U+2066-206F, U+3000, U+FEFF, U+FFF9-FFFB, U+110BD, U+110CD, U+13430-1343F, U+1BCA0-1BCA3, U+1D173-1D17A, U+E0001, U+E0020-E007F',
);

// Load only the selected definitions; large CJK sets stay out of the initial bundle.
const subsetSources = import.meta.glob<string>(
	[
		'../../../../registry/data/subsets/*.json',
		'!../../../../registry/data/subsets/*-web.json',
	],
	{ import: 'unicodeRange' },
);
const subsetLoaders = new Map(
	Object.entries(subsetSources).map(([path, load]) => [
		path.split('/').pop()?.replace('.json', '') ?? '',
		load,
	]),
);

const sortedCharacterSets = [...subsetLoaders.keys()]
	.map((value) => ({ value, label: subsetToLanguage(value) }))
	.sort((a, b) => a.label.localeCompare(b.label));

const commonSets = new Set(['latin', 'latin-ext', 'greek', 'cyrillic']);
export const characterSetOptions = [
	{
		group: 'Common sets',
		items: sortedCharacterSets.filter(({ value }) => commonSets.has(value)),
	},
	{
		group: 'More sets',
		items: sortedCharacterSets.filter(({ value }) => !commonSets.has(value)),
	},
];

export async function resolveCharacters(
	selection: CharacterSelection,
): Promise<UnicodeSet | 'all'> {
	if (selection.mode === 'all') {
		return 'all';
	}
	const problem = characterSelectionError(selection);
	if (problem) {
		throw new Error(problem);
	}
	return selection.mode === 'text'
		? textCodepoints(selection.text)
		: subsetCodepoints(selection.subsets);
}

async function subsetCodepoints(subsets: string[]) {
	const sets = await Promise.all(
		subsets.map((subset) => {
			const load = subsetLoaders.get(subset);
			if (!load) {
				throw new Error(`Unknown character set: ${subset}`);
			}
			return load().then(css.parse);
		}),
	);
	return UnicodeSet.unionAll(sets);
}
