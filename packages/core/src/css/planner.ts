import type { FontFace, VariableAxisConfig } from '../types';
import { findClosestWeight, formatStyle } from '../utils/style';
import { determineAxisKey } from '../utils/variable';

type StaticFace = FontFace & { isVariable: false; weight: number };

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
	const normalFaces = staticFaces.filter((face) => face.style === 'normal');

	const index = findClosestFace(normalFaces) ?? findClosestFace(staticFaces);

	if (!index) {
		return undefined;
	}

	return index.style === 'normal'
		? `${index.weight}.css`
		: `${index.weight}-${formatStyle(index.style)}.css`;
};

const pickVariableIndexCSS = (
	variable: VariableAxisConfig,
	facesByCSSFile: ReadonlyMap<string, readonly FontFace[]>,
): string | undefined => {
	// Match package root imports: prefer a weight or optical-size bundle over all axes.
	for (const key of [
		'wght',
		'opsz',
		determineAxisKey(variable).toLowerCase(),
	]) {
		for (const filename of [`${key}.css`, `${key}-italic.css`]) {
			if (facesByCSSFile.has(filename)) {
				return filename;
			}
		}
	}

	// Explicit targets may publish only part of the source's available axes.
	const available = [...facesByCSSFile].filter(([, faces]) =>
		faces.some((face) => face.isVariable),
	);
	return (available.find(([, faces]) =>
		faces.some((face) => face.isVariable && face.style === 'normal'),
	) ?? available[0])?.[0];
};

// One resolved face can feed multiple published CSS files, for example a static
// italic face contributes to both `400-italic.css` and `latin-italic.css`.
const groupFacesByCSSFile = (
	faces: readonly FontFace[],
): Map<string, FontFace[]> => {
	const facesByCSSFile = new Map<string, FontFace[]>();
	// Slices replace their named subset, not other scripts such as Cyrillic.
	const slicedSubsets = new Set(
		faces.filter((face) => face.sliceIndex > 0).map((face) => face.subset),
	);

	for (const face of faces) {
		for (const cssFile of getCSSFiles(face, slicedSubsets.has(face.subset))) {
			const cssFaces = facesByCSSFile.get(cssFile);

			if (cssFaces) {
				cssFaces.push(face);
			} else {
				facesByCSSFile.set(cssFile, [face]);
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

const getCSSFiles = (face: FontFace, subsetIsSliced = false): string[] => {
	const style = formatStyle(face.variantStyle ?? face.style);
	const isSlice = face.sliceIndex > 0;
	const isAggregateFace = !subsetIsSliced || isSlice;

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
export const planCSSAssets = (
	faces: readonly FontFace[],
	variable?: VariableAxisConfig,
): Map<string, FontFace[]> => {
	const facesByFile = groupFacesByCSSFile(faces);
	const indexCSSFile = variable
		? pickVariableIndexCSS(variable, facesByFile)
		: pickStaticIndexCSS(faces);
	const indexFaces = indexCSSFile ? facesByFile.get(indexCSSFile) : undefined;
	if (indexFaces) {
		facesByFile.set('index.css', indexFaces);
	}
	return facesByFile;
};
