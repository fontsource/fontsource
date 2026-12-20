import type { FontBuildResult, FontFace } from '@fontsource-utils/core';

// Quote strings as Sass strings, including interpolation from upstream names.
const quote = (value: string): string =>
	`'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'").replaceAll('#{', '\\#{').replaceAll('\n', '\\a ')}'`;

const sass = (value: unknown, key?: string): string => {
	if (value == null) {
		return 'null';
	}
	if (typeof value === 'string') {
		// Expose numeric ranges as Sass space lists to generator callbacks.
		if (
			key === 'weight' &&
			/^-?\d+(?:\.\d+)?(?: -?\d+(?:\.\d+)?)?$/.test(value)
		) {
			return value;
		}
		return quote(value);
	}
	if (typeof value === 'number' || typeof value === 'boolean') {
		return String(value);
	}
	if (Array.isArray(value)) {
		return value.length
			? `(${value.map((item) => sass(item)).join(', ')},)`
			: '()';
	}
	return `(${Object.entries(value)
		.map(([key, item]) => `${quote(key)}: ${sass(item, key)}`)
		.join(', ')})`;
};

// The selection style can differ from the CSS descriptor (e.g. a slant range).
const selectionStyle = (face: FontFace) =>
	(face.variantStyle ?? face.style) === 'normal' ? 'normal' : 'italic';

function sassFace(face: FontFace) {
	const {
		subset,
		sliceIndex,
		axisKey,
		variantStyle,
		weight,
		style,
		stretch,
		unicodeRange,
		sources,
	} = face;
	return sass({
		subset,
		...(sliceIndex && { sliceIndex }),
		...(axisKey && { axisKey: axisKey.toLowerCase() }),
		...(variantStyle && { variantStyle }),
		weight,
		style,
		stretch,
		unicodeRange,
		sources,
	});
}

/** Sass uses the same actual faces and default entrypoint as generated CSS. */
export const packageSass = (
	id: string,
	family: string,
	{ faces, entrypoints }: Pick<FontBuildResult, 'faces' | 'entrypoints'>,
	variable: boolean,
) => {
	const first = faces[entrypoints['index.css'][0]];
	const defaults = {
		weight: first.weight,
		style: selectionStyle(first),
		axis: variable ? (first.axisKey ?? 'wght').toLowerCase() : null,
	};
	const selection = {
		id,
		family,
		variable,
		defaults,
		subsets: [...new Set(faces.map((face) => face.subset))],
		styles: [...new Set(faces.map(selectionStyle))],
		weights: [...new Set(faces.map((face) => face.weight))],
		...(variable && {
			// Check each requested axis against the selected style, not the whole family.
			axisTags: Object.fromEntries(
				Object.entries(entrypoints).map(([name, indices]) => {
					const face = faces[indices[0]];
					const tags = face.axes?.map((axis) => axis.tag.toLowerCase());
					return [name, tags ?? [(face.axisKey ?? 'wght').toLowerCase()]];
				}),
			),
		}),
	};
	return `$metadata: (
${Object.entries(selection)
	.map(([key, value]) => `  ${quote(key)}: ${sass(value)},`)
	.join('\n')}
  'faces': (
${faces.map((face) => `    ${sassFace(face)},`).join('\n')}
  ),
  'entrypoints': (
${Object.entries(entrypoints)
	.map(([path, indices]) => `    ${quote(path)}: ${sass(indices)},`)
	.join('\n')}
  ),
) !default;\n`;
};
