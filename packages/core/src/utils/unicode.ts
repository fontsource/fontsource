import { formatUnicodeRanges } from '@glypht/bundler-utils';

/** Convert codepoints into a CSS `unicode-range` string. */
export const codepointsToRangeString = (
	codepoints: number[] | undefined,
): string => {
	const sorted = Array.from(new Set(codepoints))
		.sort((a, b) => a - b)
		.values();
	const first = sorted.next();
	if (first.done) {
		return '';
	}
	const ranges: (number | [number, number])[] = [];

	let start = first.value;
	let end = start;
	for (const point of sorted) {
		if (point !== end + 1) {
			ranges.push(start === end ? start : [start, end]);
			start = point;
		}
		end = point;
	}
	ranges.push(start === end ? start : [start, end]);

	return formatUnicodeRanges(ranges).join(', ').toUpperCase();
};
