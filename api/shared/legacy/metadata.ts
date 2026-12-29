import type { VariableAxes } from '@fontsource-utils/formats/catalog';

// Only the frozen fields needed by the historical CSS and binary routes.
export interface LegacyFontMetadata {
	id: string;
	family: string;
	subsets: string[];
	weights: number[];
	styles: ('normal' | 'italic')[];
	variable: false | VariableAxes;
	lastModified: string;
	unicodeRange: Record<string, string>;
}

// Numeric slices use bracketed keys in v5 metadata but plain file names.
export function legacyCoverage(metadata: LegacyFontMetadata) {
	const unicodeRange = Object.fromEntries(
		Object.entries(metadata.unicodeRange).map(([key, range]) => [
			key.replace(/^\[|\]$/g, ''),
			range,
		]),
	);
	return {
		unicodeRange,
		subsets: [...new Set([...Object.keys(unicodeRange), ...metadata.subsets])],
	};
}
