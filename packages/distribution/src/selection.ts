import type {
	RegistryFamilyDetail,
	RegistrySubsetSchema,
} from '@fontsource-utils/formats/views';
import { isIconFamily } from '@fontsource-utils/providers/policy';

import { historicalDefinitions } from './v5-imports.ts';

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
export function indivisibleSubset(
	family: Omit<SelectionFamily, 'distribution'>,
) {
	if (isIconFamily(family)) {
		return 'icons';
	}
	const { id, classifications } = family;
	if (
		['noto-color-emoji', 'noto-emoji', 'noto-color-emoji-compat-test'].includes(
			id,
		)
	) {
		return 'emoji';
	}
	if (id.endsWith('-math')) {
		return 'math';
	}
	if (
		classifications.includes('symbols') ||
		['adobe-blank', 'linefont', 'wavefont'].includes(id)
	) {
		return 'symbols';
	}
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

export const automaticScripts = Object.freeze({
	...scriptSubsets,
	...cjkSubsets,
	Adlm: 'adlam',
});
// Language IDs can include a region after the script, e.g. yo_Latn_BJ.
export const languageScript = (id: string) =>
	id.split('_').find((part) => /^[A-Z][a-z]{3}$/.test(part)) ?? '';

type DefinitionFamily = SelectionFamily &
	Pick<RegistryFamilyDetail, 'languages'>;

// Hash and freeze only this family's definitions, in declaration order.
export function selectDefinitions(
	family: DefinitionFamily,
	definitions: SubsetDefinitions,
	missing = (key: string) =>
		new Error(`${family.id}: missing or mismatched subset definition ${key}`),
) {
	const selected: SubsetDefinitions = {};
	for (const key of requiredDefinitions(family)) {
		const subset = definitions[key];
		if (subset?.id !== key) {
			throw missing(key);
		}
		selected[key] = subset;
	}
	return selected;
}

export function requiredDefinitions(family: DefinitionFamily) {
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
	if (indivisibleSubset(family)) {
		return new Set<string>();
	}
	// Use v5 names as candidates, never as proof of coverage. Core intersects
	// each definition with each source and keeps the remainder as extra.
	const names = historicalDefinitions(family.id);
	const scripts = new Set(family.languages.map(languageScript));
	for (const [script, name] of Object.entries(scriptSubsets)) {
		if (scripts.has(script)) {
			names.add(name);
		}
	}
	if (!Object.values(cjkSubsets).some((name) => names.has(name))) {
		const selected = Object.entries(cjkSubsets).find(([script]) =>
			scripts.has(script),
		);
		if (selected) {
			names.add(selected[1]);
		}
	}
	if (!names.size) {
		names.add('latin');
	}
	// Newly recognized scripts must not displace the previous Latin fallback.
	if (scripts.has('Adlm')) {
		names.add(automaticScripts.Adlm);
	}
	return names;
}

export function selectCharacters(
	family: SelectionFamily,
	subsetsById: SubsetDefinitions,
	kind: 'static' | 'variable',
): { subset: string; sliceIndex?: number; unicodeRange: string }[] {
	const selection = family.distribution.characters;
	if (selection.type === 'all') {
		const whole = indivisibleSubset(family);
		return whole
			? [{ subset: whole, unicodeRange: 'U+0000-10FFFF' }]
			: Object.values(subsetsById).map(({ id, unicodeRange }) => ({
					subset: id,
					unicodeRange,
				}));
	}

	// Keep direct CJK imports. Only static packages need the combined emoji file.
	const omitEmoji = kind === 'variable' && selection.slicingSubset === 'emoji';
	const named = selection.subsets
		.filter(({ id }) => !omitEmoji || id !== 'emoji')
		.map(({ id, definition }) => ({
			subset: id,
			unicodeRange: subsetsById[definition].unicodeRange,
		}));
	if (!selection.slicing) {
		return named;
	}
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
	return [...sliced, ...named];
}
