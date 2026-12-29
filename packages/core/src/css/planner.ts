import type { FontFace, VariableAxisConfig } from '../types';
import { findClosestWeight, formatStyle } from '../utils/style';
import {
	type CharacterSelection,
	getSlicedSubsets,
	isBundled,
	requestedSlices,
} from '../utils/subsets';
import { determineAxisKey } from '../utils/variable';

type VariantStyle = 'normal' | 'italic';

const variantStyle = (face: FontFace) =>
	formatStyle(face.variantStyle ?? face.style);

const cssFilename = (name: string | number, style: VariantStyle) =>
	style === 'normal' ? `${name}.css` : `${name}-italic.css`;

// Prefer the normal bundle closest to 400, falling back to italic-only families.
const pickStaticIndexCSS = (
	faces: readonly FontFace[],
	slicedSubsets: ReadonlySet<string>,
): string | undefined => {
	const weights: Record<VariantStyle, number[]> = { normal: [], italic: [] };
	for (const face of faces) {
		if (
			!face.isVariable &&
			typeof face.weight === 'number' &&
			isBundled(face, slicedSubsets)
		) {
			weights[variantStyle(face)].push(face.weight);
		}
	}
	const style = weights.normal.length ? 'normal' : 'italic';
	if (!weights[style].length) {
		return undefined;
	}
	return cssFilename(findClosestWeight(weights[style]), style);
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
		for (const filename of [
			cssFilename(key, 'normal'),
			cssFilename(key, 'italic'),
		]) {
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
		if (face.isVariable || face.sliceIndex) {
			continue;
		}
		const base = cssFilename(face.subset, 'normal');
		if (facesByCSSFile.has(base)) {
			continue;
		}
		const italic = facesByCSSFile.get(cssFilename(face.subset, 'italic'));
		if (italic) {
			facesByCSSFile.set(base, italic);
		}
	}
	return facesByCSSFile;
};

const getCSSFiles = (face: FontFace, isAggregateFace: boolean): string[] => {
	const style = variantStyle(face);
	const isSlice = face.sliceIndex > 0;

	if (face.isVariable) {
		if (!isAggregateFace) {
			return [];
		}

		const axisKey = (face.axisKey ?? 'wght').toLowerCase();
		return [cssFilename(axisKey, style)];
	}

	const assetFilenames = isAggregateFace
		? [cssFilename(face.weight, style)]
		: [];

	// Named subsets and full-repertoire builds keep their direct entrypoints.
	if (!isSlice) {
		assetFilenames.push(
			cssFilename(face.subset, style),
			cssFilename(`${face.subset}-${face.weight}`, style),
		);
	}

	return assetFilenames;
};

/** Rebuild native imports from a build request and its emitted faces, without font bytes. */
export function planBuildEntrypoints(
	faces: readonly FontFace[],
	config: CharacterSelection & {
		targets: readonly (
			| { type: 'static' }
			| { type: 'variable'; axes: VariableAxisConfig }
		)[];
	},
) {
	let variable: VariableAxisConfig | undefined;
	for (const target of config.targets) {
		if (target.type === 'variable') {
			variable ??= {};
			Object.assign(variable, target.axes);
		}
	}
	return planCSSEntrypoints(faces, variable, requestedSlices(config));
}

/** Select the exact faces behind each published CSS entrypoint. */
export const planCSSEntrypoints = (
	faces: readonly FontFace[],
	variable?: VariableAxisConfig,
	slicedSubsets: ReadonlySet<string> = getSlicedSubsets(faces),
): Record<string, number[]> => {
	const facesByFile = groupFacesByCSSFile(faces, slicedSubsets);
	const indexCSSFile = variable
		? pickVariableIndexCSS(variable, faces, facesByFile)
		: pickStaticIndexCSS(faces, slicedSubsets);
	const indexFaces = indexCSSFile ? facesByFile.get(indexCSSFile) : undefined;
	if (indexFaces) {
		facesByFile.set('index.css', indexFaces);
	}
	return Object.fromEntries(facesByFile);
};
