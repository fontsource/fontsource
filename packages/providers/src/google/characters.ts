import { compareStrings } from '@fontsource-utils/formats/content';
import type { FamilyDistribution } from '@fontsource-utils/formats/family';

// Google names the complete CJK repertoire; Fontsource publishes the matching
// NAM definition as smaller web slices.
const SLICING_BY_SUBSET: Readonly<Partial<Record<string, string>>> = {
	'chinese-hongkong': 'hongkong-chinese-web',
	'chinese-simplified': 'simplified-chinese-web',
	'chinese-traditional': 'traditional-chinese-web',
	japanese: 'japanese-web',
	korean: 'korean-web',
};

// Reviewed exclusions for unusable provider declarations.
const SUBSET_EXCLUSIONS: Record<string, Record<string, string>> = {
	lusitana: {
		'latin-ext':
			'The bold source only contributes U+0020 (space). Revisit when the fonts change.',
	},
};

export const googleCharacters = (
	id: string,
	declared: readonly string[],
	definitions: ReadonlySet<string>,
	previous: FamilyDistribution['characters'],
	warnings: string[],
): FamilyDistribution['characters'] => {
	// Frozen web slices describe mixed families, not emoji-only fonts.
	if (declared.every((subset) => subset === 'menu' || subset === 'emoji')) {
		return 'all';
	}
	const subsets: Array<{ id: string; definition: string }> = [];
	let slicing: { subset: string; definition: string } | undefined;
	for (const subset of [...new Set(declared)].sort(compareStrings)) {
		if (subset === 'menu' || SUBSET_EXCLUSIONS[id]?.[subset]) {
			continue;
		}
		const hasEmojiSnapshot =
			subset === 'emoji' && definitions.has(`${id}-emoji`);
		const definition = hasEmojiSnapshot ? `${id}-emoji` : subset;
		const slices = hasEmojiSnapshot
			? `${definition}-web`
			: SLICING_BY_SUBSET[subset];
		if (!definitions.has(definition) || (slices && !definitions.has(slices))) {
			const message = `${id}: missing subset definition for ${subset}`;
			// A broken NAM snapshot is not a withdrawal by Google.
			if (previous !== 'all' && previous.subsets.some((s) => s.id === subset)) {
				throw new Error(message);
			}
			warnings.push(message);
			continue;
		}
		if (slices) {
			if (slicing) {
				throw new Error(`${id} has multiple slicing subsets`);
			}
			slicing = { subset, definition: slices };
		}
		subsets.push({ id: subset, definition });
	}
	if (!subsets.length) {
		throw new Error(`${id} has no supported named subsets`);
	}
	const preferred = previous === 'all' ? undefined : previous.defaultSubset;
	const defaultSubset =
		subsets.find((s) => s.id === preferred) ??
		subsets.find((s) => s.id === 'latin') ??
		subsets[0];
	return {
		defaultSubset: defaultSubset.id,
		subsets,
		...(slicing ? { slicing } : {}),
	};
};
