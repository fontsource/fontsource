interface LicenseData {
	type: string;
	url: string;
	attribution: string;
}

export const FONT_STYLES = ['normal', 'italic'] as const;
export const FONT_CATEGORIES = [
	'sans-serif',
	'serif',
	'display',
	'handwriting',
	'monospace',
	'icons',
	'other',
] as const;
export const FONT_TYPES = ['google', 'league', 'icons', 'other'] as const;

type FontStyle = (typeof FONT_STYLES)[number];
type FontCategory = (typeof FONT_CATEGORIES)[number];
type FontType = (typeof FONT_TYPES)[number];

interface AxisValue {
	default: string;
	min: string;
	max: string;
	step: string;
}

export type VariableAxes = Record<string, AxisValue>;

/**
 * Upstream subset keys may be wrapped in brackets, so callers should normalize
 * them before comparing against published asset filenames.
 */
type UnicodeRangeMap = Record<string, string>;

interface SourceFontSummary {
	id: string;
	family: string;
	subsets: string[];
	weights: number[];
	styles: FontStyle[];
	defSubset: string;
	lastModified: string;
	category: FontCategory;
	type: FontType;
}

export interface SourceFontMetadata extends SourceFontSummary {
	variable: false | VariableAxes;
	variableFamily?: string;
	version: string;
	license: LicenseData;
	source: string;
	npmVersion?: string;
	unicodeRange: UnicodeRangeMap;
}

export type FontCatalog = Record<string, SourceFontMetadata>;

/** The v5 catalog stores numeric slice ranges as `[0]`, but publishes `0` files. */
export const legacyRanges = (ranges: UnicodeRangeMap) =>
	Object.fromEntries(
		Object.entries(ranges).map(([key, range]) => [
			key.replace(/^\[|\]$/g, ''),
			range,
		]),
	);

/**
 * Returns the union of explicit subset names and unicode-range keys.
 *
 * The legacy metadata API exposed both views, so downstream consumers expect
 * subset-driven URLs to work for either representation.
 */
export const getMetadataSubsetKeys = (
	metadata: SourceFontMetadata,
): string[] => {
	const unicodeKeys = Object.keys(legacyRanges(metadata.unicodeRange));

	return unicodeKeys.length > 0
		? Array.from(new Set([...unicodeKeys, ...metadata.subsets]))
		: metadata.subsets;
};

export function buildVariableIndex(
	catalog: Record<
		string,
		Pick<SourceFontMetadata, 'family' | 'variable' | 'variableFamily'>
	>,
) {
	const index: Record<string, { family: string; axes: VariableAxes }> = {};
	for (const [id, { family, variable, variableFamily }] of Object.entries(
		catalog,
	)) {
		if (variable) {
			index[id] = { family: variableFamily ?? family, axes: variable };
		}
	}
	return index;
}
