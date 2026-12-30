import type { FontConfig } from '@fontsource-utils/core/css';
import type { VariableAxes } from '@fontsource-utils/formats/catalog';

import { type LegacyFontMetadata, legacyCoverage } from './metadata.ts';

// A font's native wght axis can extend beyond CSS font-weight (e.g. Lineal).
const legacyCssAxes = (axes: VariableAxes): VariableAxes => {
	const weight = axes.wght;
	if (!weight) {
		return axes;
	}
	return {
		...axes,
		wght: {
			...weight,
			min: String(Math.max(1, Number(weight.min))),
			max: String(Math.min(1000, Number(weight.max))),
		},
	};
};

// Some v5 variable packages (e.g. Playwrite) ship an unsliced fallback
// instead of the static sibling’s named subsets and Unicode ranges.
export function legacyVariableSubsets(
	subsets: string[],
	files: Iterable<string>,
) {
	for (const file of files) {
		if (file.startsWith('fallback-') && file.endsWith('.woff2')) {
			return [...new Set([...subsets, 'fallback'])];
		}
	}
	return subsets;
}

export const buildFontConfig = (
	metadata: LegacyFontMetadata,
	axes?: VariableAxes,
): FontConfig => ({
	id: metadata.id,
	family: metadata.family,
	...legacyCoverage(metadata),
	weights: metadata.weights,
	styles: metadata.styles,
	formats: axes ? ['woff2'] : ['woff2', 'woff'],
	...(axes ? { variable: legacyCssAxes(axes) } : {}),
});
