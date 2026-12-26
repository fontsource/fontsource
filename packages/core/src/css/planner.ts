import type { FontCharacterSet, FontFace, VariableAxisConfig } from '../types';
import { findClosestWeight, formatStyle } from '../utils/style';
import { determineAxisKey } from '../utils/variable';

type StaticFace = FontFace & { isVariable: false; weight: number };

const selectionStyle = (face: FontFace) => face.variantStyle ?? face.style;

const isStaticFace = (face: FontFace): face is StaticFace =>
	!face.isVariable && typeof face.weight === 'number';

// Packages prefer a 400 weight normal face for `index.css`, but there are fonts
// which do not have weight 400, or are only italic.
const pickStaticIndexCSS = (faces: readonly FontFace[]): string | undefined => {
	const findClosestFace = (candidates: readonly StaticFace[]) => {
		if (candidates.length === 0) {
			return undefined;
		}

		const weight = findClosestWeight(candidates.map((face) => face.weight));
		return candidates.find((face) => face.weight === weight);
	};

	const staticFaces = faces.filter(isStaticFace);
	const normalFaces = staticFaces.filter(
		(face) => selectionStyle(face) === 'normal',
	);

	const index = findClosestFace(normalFaces) ?? findClosestFace(staticFaces);

	if (!index) {
		return undefined;
	}

	const style = selectionStyle(index);
	return style === 'normal'
		? `${index.weight}.css`
		: `${index.weight}-${formatStyle(style)}.css`;
};

const pickVariableIndexCSS = (
	variable: VariableAxisConfig,
	faces: readonly FontFace[],
	entrypoints: ReadonlyMap<string, readonly number[]>,
): string | undefined => {
	// Match package root imports: prefer a weight or optical-size bundle over all axes.
	for (const key of [
		'wght',
		'opsz',
		determineAxisKey(variable).toLowerCase(),
	]) {
		for (const filename of [`${key}.css`, `${key}-italic.css`]) {
			if (entrypoints.has(filename)) {
				return filename;
			}
		}
	}

	// Explicit targets may publish only part of the source's available axes.
	const available = [...entrypoints].filter(([, indices]) =>
		indices.some((index) => faces[index]?.isVariable),
	);
	return (available.find(([, indices]) =>
		indices.some(
			(index) => faces[index]?.isVariable && faces[index]?.style === 'normal',
		),
	) ?? available[0])?.[0];
};

type Selection = Pick<FontCharacterSet, 'subset' | 'sliceIndex'>;

export const getSlicedSubsets = (selections: readonly Selection[]) =>
	new Set(
		selections
			.filter((face) => (face.sliceIndex ?? 0) > 0)
			.map((face) => face.subset),
	);

// Numbered slices replace only their own standalone subset in aggregate CSS.
export const isBundled = (
	face: Selection,
	slicedSubsets: ReadonlySet<string>,
) => (face.sliceIndex ?? 0) > 0 || !slicedSubsets.has(face.subset);

// One resolved face can feed multiple published CSS files, for example a static
// italic face contributes to both `400-italic.css` and `latin-italic.css`.
const groupFacesByCSSFile = (
	faces: readonly FontFace[],
	slicedSubsets: ReadonlySet<string>,
): Map<string, number[]> => {
	const facesByCSSFile = new Map<string, number[]>();

	for (const [index, face] of faces.entries()) {
		for (const cssFile of getCSSFiles(face, isBundled(face, slicedSubsets))) {
			const cssFaces = facesByCSSFile.get(cssFile);

			if (cssFaces) {
				cssFaces.push(index);
			} else {
				facesByCSSFile.set(cssFile, [index]);
			}
		}
	}

	// Keep the base import usable for a subset that has no upright face.
	for (const face of faces) {
		if (face.isVariable || face.sliceIndex || face.style === 'normal') {
			continue;
		}
		const base = `${face.subset}.css`;
		const italic = facesByCSSFile.get(`${face.subset}-italic.css`);
		if (italic && !facesByCSSFile.has(base)) {
			facesByCSSFile.set(base, italic);
		}
	}
	return facesByCSSFile;
};

const getCSSFiles = (face: FontFace, isAggregateFace: boolean): string[] => {
	const style = formatStyle(selectionStyle(face));
	const isSlice = face.sliceIndex > 0;

	if (face.isVariable) {
		if (!isAggregateFace) {
			return [];
		}

		const axisKey = (face.axisKey ?? 'wght').toLowerCase();
		return [style === 'normal' ? `${axisKey}.css` : `${axisKey}-${style}.css`];
	}

	const suffix = style === 'normal' ? '' : `-${style}`;
	const assetFilenames = isAggregateFace ? [`${face.weight}${suffix}.css`] : [];

	// Named subsets and full-repertoire builds keep their direct entrypoints.
	if (!isSlice) {
		assetFilenames.push(
			`${face.subset}${suffix}.css`,
			`${face.subset}-${face.weight}${suffix}.css`,
		);
	}

	return assetFilenames;
};

/** Select the exact faces behind each published CSS entrypoint. */
export const planCSSEntrypoints = (
	faces: readonly FontFace[],
	variable?: VariableAxisConfig,
	slicedSubsets: ReadonlySet<string> = getSlicedSubsets(faces),
): Record<string, number[]> => {
	const facesByFile = groupFacesByCSSFile(faces, slicedSubsets);
	const indexCSSFile = variable
		? pickVariableIndexCSS(variable, faces, facesByFile)
		: pickStaticIndexCSS(faces);
	const indexFaces = indexCSSFile ? facesByFile.get(indexCSSFile) : undefined;
	if (indexFaces) {
		facesByFile.set('index.css', indexFaces);
	}
	return Object.fromEntries(facesByFile);
};
