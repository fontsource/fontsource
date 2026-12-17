import type { FontInspection } from './inspection';
export const supportsCodepoint = (
	ranges: FontInspection['unicodeRanges'],
	codepoint: number,
): boolean =>
	ranges.some((range) =>
		typeof range === 'number'
			? range === codepoint
			: range[0] <= codepoint && codepoint <= range[1],
	);

export const codepointHex = (value: number): string =>
	value.toString(16).toUpperCase().padStart(4, '0');

export const isVariationSelector = (codepoint: number): boolean =>
	// Variation sequences are inspected separately from the base cmap range.
	(codepoint >= 0xfe00 && codepoint <= 0xfe0f) ||
	(codepoint >= 0xe0100 && codepoint <= 0xe01ef);
