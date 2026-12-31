import type {
	AxisInfo,
	FontRef,
	StyleValue,
	SubsetAxisInfo,
} from '@glypht/core';

// biome-ignore lint/style/useConsistentTypeDefinitions: public axes must stay assignable to Record<string, string | number>.
export type FontInspectionAxis = {
	tag: string;
	min: number;
	max: number;
	default: number;
};

export const axisRange = (value: {
	min: number;
	max: number;
	defaultValue: number;
}) => ({
	min: value.min,
	max: value.max,
	// Glypht's subset metadata retains the source default when a range is narrowed.
	// The emitted fvar default is clamped to that retained range.
	default: Math.min(value.max, Math.max(value.min, value.defaultValue)),
});

const styleAxis = (
	tag: string,
	value: StyleValue,
): FontInspectionAxis | null =>
	value.type === 'variable' ? { tag, ...axisRange(value.value) } : null;

/** Read retained axes from either an original or subsetted Glypht font. */
export const inspectFontAxes = (font: {
	styleValues: FontRef['styleValues'];
	axes: Array<AxisInfo | SubsetAxisInfo>;
}): FontInspectionAxis[] =>
	[
		styleAxis('wght', font.styleValues.weight),
		styleAxis('wdth', font.styleValues.width),
		styleAxis('ital', font.styleValues.italic),
		styleAxis('slnt', font.styleValues.slant),
		...font.axes.map((axis) =>
			'type' in axis
				? styleAxis(axis.tag, axis)
				: { tag: axis.tag, ...axisRange(axis) },
		),
	]
		.filter((axis): axis is FontInspectionAxis => axis !== null)
		.sort((left, right) =>
			left.tag < right.tag ? -1 : left.tag > right.tag ? 1 : 0,
		);
