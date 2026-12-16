import type { FontConfig } from '@fontsource-utils/core';
import type {
	SourceFontMetadata,
	VariableAxes,
} from '@fontsource-utils/registry/legacy-catalog';
import {
	getMetadataSubsetKeys,
	legacyRanges,
} from '@fontsource-utils/registry/legacy-catalog';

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
	metadata: SourceFontMetadata,
	overrides: { formats: FontConfig['formats']; axes?: VariableAxes },
): FontConfig => ({
	id: metadata.id,
	family: metadata.family,
	subsets: getMetadataSubsetKeys(metadata),
	weights: metadata.weights,
	styles: metadata.styles,
	unicodeRange: legacyRanges(metadata.unicodeRange),
	formats: overrides.formats,
	...(overrides.axes ? { variable: legacyCssAxes(overrides.axes) } : {}),
});
