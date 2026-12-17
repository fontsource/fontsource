import { UnicodeSet } from '@ayuhito/unicode-set';
import * as css from '@ayuhito/unicode-set/css';

import { subsetToLanguage } from '@/utils/language/subsets';
import { type CharacterSelection, characterSelectionError } from './model';
import { textCodepoints } from './utils';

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
