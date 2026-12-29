import type {
	RegistryFamilyDetail,
	RegistrySubsetSchema,
} from '@fontsource-utils/formats/views';
import { isIconFamily } from '@fontsource-utils/providers/policy';

import { historicalSubsets, replacementSubset } from './v5-imports.ts';

export type SelectionFamily = Pick<
	RegistryFamilyDetail,
	'id' | 'provider' | 'classifications' | 'symbols' | 'distribution'
>;
export type SubsetDefinitions = Record<
	string,
	ReturnType<typeof RegistrySubsetSchema.parse>
>;

// Splitting name ligatures, emoji sequences or math layout across faces
// breaks shaping, even if the union of codepoints is unchanged.
function indivisibleSubset(family: SelectionFamily) {
	if (isIconFamily(family)) return 'icons';
	const { id, classifications } = family;
	if (
		['noto-color-emoji', 'noto-emoji', 'noto-color-emoji-compat-test'].includes(
			id,
		)
	)
		return 'emoji';
	if (id.endsWith('-math')) return 'math';
	if (
		classifications.includes('symbols') ||
		['adobe-blank', 'linefont', 'wavefont'].includes(id)
	)
		return 'symbols';
	return undefined;
}

const scriptSubsets = {
	Latn: 'latin',
	Cyrl: 'cyrillic',
	Grek: 'greek',
	Arab: 'arabic',
	Hebr: 'hebrew',
	Deva: 'devanagari',
	Thai: 'thai',
	Taml: 'tamil',
	Sinh: 'sinhala',
	Mlym: 'malayalam',
	Khmr: 'khmer',
	Beng: 'bengali',
	Guru: 'gurmukhi',
	Knda: 'kannada',
	Gujr: 'gujarati',
	Telu: 'telugu',
	Armn: 'armenian',
	Geor: 'georgian',
	Brah: 'brahmi',
	Thaa: 'thaana',
	Tfng: 'tifinagh',
	Newa: 'newa',
	Copt: 'coptic',
	Runr: 'runic',
};
// Prefer one East Asian subset, in this order, unless v5 already selected one.
const cjkSubsets = {
	Kore: 'korean',
	Jpan: 'japanese',
	Hans: 'chinese-simplified',
	Hant: 'chinese-traditional',
};

export const automaticScripts = () => ({ ...scriptSubsets, ...cjkSubsets });
export const languageScript = (id: string) => id.slice(id.lastIndexOf('_') + 1);

// Resolve definitions in declaration order for the archive, builder and offline CLI.
export function requiredDefinitions(
	family: SelectionFamily & Pick<RegistryFamilyDetail, 'languages'>,
) {
	const { characters } = family.distribution;
	if (characters.type === 'subsets') {
		const required = new Set(
			characters.subsets.map(({ definition }) => definition),
		);
		if (characters.slicing) {
			required.add(characters.slicing);
		}
		return required;
	}
	if (indivisibleSubset(family)) return new Set<string>();
	// Use v5 names as candidates, never as proof of coverage. Core intersects
	// each definition with each source and keeps the remainder as extra.
	const names = new Set(historicalSubsets(family.id).map(replacementSubset));
	const scripts = new Set(family.languages.map(languageScript));
	for (const [script, name] of Object.entries(scriptSubsets)) {
		if (scripts.has(script)) names.add(name);
	}
	if (!Object.values(cjkSubsets).some((name) => names.has(name))) {
		const selected = Object.entries(cjkSubsets).find(([script]) =>
			scripts.has(script),
		);
		if (selected) names.add(selected[1]);
	}
	if (!names.size) names.add('latin');
	return names;
}

export function selectCharacters(
	family: SelectionFamily,
	subsetsById: SubsetDefinitions,
	kind: 'static' | 'variable',
) {
	const { distribution } = family;
	const variable = kind === 'variable';
	// Keep coverage serializable for compilation fingerprints. Parse only on a cache miss.
	let characters: {
		subset: string;
		sliceIndex?: number;
		unicodeRange: string;
	}[];
	if (distribution.characters.type === 'all') {
		const whole = indivisibleSubset(family);
		characters = whole
			? [{ subset: whole, unicodeRange: 'U+0000-10FFFF' }]
			: Object.values(subsetsById).map(({ id, unicodeRange }) => ({
					subset: id,
					unicodeRange,
				}));
	} else {
		const selection = distribution.characters;
		// Only static packages expose the standalone emoji CSS import. Variable
		// bundles reference the numbered slices, not a second unsliced WOFF2.
		const emojiSlices = selection.slicingSubset === 'emoji';
		characters = selection.subsets
			.filter(({ id }) => !(variable && emojiSlices && id === 'emoji'))
			.map(({ id, definition }) => ({
				subset: id,
				unicodeRange: subsetsById[definition].unicodeRange,
			}));
		if (selection.slicing) {
			const slices = subsetsById[selection.slicing].slices;
			const subset = selection.slicingSubset;
			if (!slices?.length || !subset) {
				throw new Error(`${family.id}: incomplete slicing definition`);
			}
			const sliced = slices.map((slice) => ({
				subset,
				sliceIndex: Number(slice.id),
				unicodeRange: slice.unicodeRange,
			}));
			characters = [...sliced, ...characters];
		}
		// Browsers check overlapping ranges in reverse order. Prefer the default
		// subset (even when sliced), then other named faces, then numbered slices.
		characters.sort(
			(a, b) =>
				Number(a.subset === selection.defaultSubset) -
				Number(b.subset === selection.defaultSubset),
		);
	}
	return characters;
}
