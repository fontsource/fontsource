import type { FontInspection } from '../inspection';
import { codepointHex } from '../unicode';

export {
	type FontInspection,
	type FontInspectionAxis,
	inspectFont,
} from '../inspection';

const COLOR_TABLES = new Set([
	'CBDT',
	'CBLC',
	'COLR',
	'CPAL',
	'EBDT',
	'EBLC',
	'SVG ',
	'sbix',
]);
const BITMAP_TABLES = new Set(['CBDT', 'EBDT', 'sbix']);

const outlineKind = (
	tables: readonly string[],
): 'glyf' | 'cff2' | 'cff' | 'bitmap' => {
	if (tables.includes('glyf')) {
		return 'glyf';
	}
	if (tables.includes('CFF2')) {
		return 'cff2';
	}
	if (tables.includes('CFF ')) {
		return 'cff';
	}
	if (tables.some((table) => BITMAP_TABLES.has(table))) {
		return 'bitmap';
	}
	throw new Error(`Unsupported font outline: ${tables.join(', ')}`);
};

export const summarizeFont = (font: FontInspection) => ({
	fontVersion: font.fontVersion,
	glyphs: font.glyphs,
	weight: font.weight,
	style: font.style,
	axes: font.axes,
	codepoints: font.unicodeRanges.reduce<number>(
		(count, range) =>
			count + (typeof range === 'number' ? 1 : range[1] - range[0] + 1),
		0,
	),
	unicodeRange: font.unicodeRanges
		.map((range) => {
			const [start, end] = typeof range === 'number' ? [range, range] : range;
			return start === end
				? `U+${codepointHex(start)}`
				: `U+${codepointHex(start)}-${codepointHex(end)}`;
		})
		.join(', '),
	features: font.features,
	outline: outlineKind(font.tables),
	colorTables: font.tables
		.filter((table) => COLOR_TABLES.has(table))
		.toSorted(),
});
export const fontSupportsStyle = (
	font: Pick<FontInspection, 'style' | 'axes'>,
	style: 'normal' | 'italic',
): boolean => {
	const italicAxis = font.axes.find(
		(axis) => axis.tag.toLowerCase() === 'ital',
	);
	if (style === 'italic') {
		return font.style === 'italic' || (italicAxis?.max ?? 0) >= 1;
	}
	return (
		font.style === 'normal' ||
		Boolean(italicAxis && italicAxis.min <= 0 && italicAxis.max >= 0)
	);
};

export const fontSupportsWeight = (
	font: Pick<FontInspection, 'weight'>,
	weight: number,
): boolean =>
	typeof font.weight === 'number'
		? font.weight === weight
		: font.weight.min <= weight && font.weight.max >= weight;
