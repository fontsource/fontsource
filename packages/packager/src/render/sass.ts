import type { FontBuildResult, FontFace } from '@fontsource-utils/core';

// Quote strings as Sass strings, including interpolation from upstream names.
const quote = (value: string): string =>
	`'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'").replaceAll('#{', '\\#{').replaceAll('\n', '\\a ').replaceAll('\r', '\\d ').replaceAll('\f', '\\c ')}'`;

const sass = (value: unknown, key?: string): string => {
	if (value === null || value === undefined) {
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
	return sass({
		subset: face.subset,
		...(face.sliceIndex && { sliceIndex: face.sliceIndex }),
		...(face.axisKey && { axisKey: face.axisKey.toLowerCase() }),
		...(face.variantStyle && { variantStyle: face.variantStyle }),
		weight: face.weight,
		style: face.style,
		stretch: face.stretch,
		unicodeRange: face.unicodeRange,
		sources: face.sources,
	});
}

type Stylesheets = Pick<FontBuildResult, 'faces' | 'entrypoints'>;

// An axis can be available in italic but not upright. Each stylesheet
// groups faces from the same bundle and style.
function stylesheetAxes({ faces, entrypoints }: Stylesheets) {
	const tags: Record<string, string[]> = {};
	for (const [name, [first]] of Object.entries(entrypoints)) {
		const face = faces[first];
		tags[name] = face.axes?.map((axis) => axis.tag.toLowerCase()) ?? [
			(face.axisKey ?? 'wght').toLowerCase(),
		];
	}
	return tags;
}

/** Sass uses the same actual faces and default entrypoint as generated CSS. */
export const packageSass = (
	id: string,
	family: string,
	stylesheets: Stylesheets,
	variable: boolean,
) => {
	const { faces, entrypoints } = stylesheets;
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
		...(variable && { axisTags: stylesheetAxes(stylesheets) }),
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
