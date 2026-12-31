import { UnicodeSet } from '@ayuhito/unicode-set';
import * as hex from '@ayuhito/unicode-set/hex';
import type { Family } from '@fontsource-utils/formats/family';

const surrogates = UnicodeSet.range(0xd800, 0xdfff);

export function assertScalars(coverage: UnicodeSet, context: string) {
	if (!coverage.isDisjointFrom(surrogates)) {
		throw new Error(`${context}: Invalid Unicode scalar (surrogate)`);
	}
	return coverage;
}

const variationSelectors = new UnicodeSet([
	[0xfe00, 0xfe0f],
	[0xe0100, 0xe01ef],
]);

export function sampleCodepoints(sampleText: Family['sampleText']) {
	// Report missing characters in reading order. Variation selectors aren't in the base cmap.
	const points = new Set<number>();
	for (const character of Object.values(sampleText ?? {}).join('')) {
		const point = character.codePointAt(0);
		if (
			point !== undefined &&
			character.trim() &&
			!variationSelectors.has(point)
		) {
			points.add(point);
		}
	}
	return points;
}

export function assertSampleCoverage(
	id: string,
	path: string,
	sample: ReadonlySet<number>,
	coverage: UnicodeSet,
) {
	for (const point of sample) {
		if (!coverage.has(point)) {
			throw new Error(
				`${id} sample text contains U+${hex.format(point).padStart(4, '0')} missing from ${path}`,
			);
		}
	}
}
