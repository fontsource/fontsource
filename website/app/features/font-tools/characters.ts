import type { FontBuildCharacters } from '@fontsource-utils/core';

import { subsetToLanguage } from '@/utils/language/subsets';
import { type CharacterSelection, characterSelectionError } from './model';
import { textCodepoints } from './utils';

// Load only the selected definitions; large CJK sets stay out of the initial bundle.
const subsetSources = import.meta.glob<string[][]>(
	[
		'../../../../registry/data/subsets/*.json',
		'!../../../../registry/data/subsets/*-web.json',
	],
	{ import: 'ranges' },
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

export const resolveCharacters = async (
	selection: CharacterSelection,
): Promise<{ characters: FontBuildCharacters; codepoints: number[] }> => {
	if (selection.mode === 'all') {
		return { characters: 'all', codepoints: [] };
	}
	const problem = characterSelectionError(selection);
	if (problem) {
		throw new Error(problem);
	}
	const codepoints =
		selection.mode === 'text'
			? textCodepoints(selection.text)
			: await subsetCodepoints(selection.subsets);
	codepoints.sort((a, b) => a - b);
	return {
		codepoints,
		characters: [{ subset: 'custom', codepoints }],
	};
};

async function subsetCodepoints(subsets: string[]) {
	const sets = await Promise.all(
		subsets.map((subset) => {
			const load = subsetLoaders.get(subset);
			if (!load) {
				throw new Error(`Unknown character set: ${subset}`);
			}
			return load();
		}),
	);
	const points = new Set<number>();
	for (const ranges of sets) {
		for (const [from, to] of ranges) {
			const end = Number.parseInt(to, 16);
			for (let point = Number.parseInt(from, 16); point <= end; point++) {
				points.add(point);
			}
		}
	}
	return [...points];
}
