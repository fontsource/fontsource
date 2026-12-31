import type {
	FontConfig,
	FontFace,
	FontStyle,
	VariableAxisKey,
} from '../types';
import { generateFontFilename } from './filename';
import { findClosestWeight, formatAxisValue } from './style';
import { normalizeKebabCase } from './text';
import {
	getFaceStretch,
	getFaceStyle,
	getVariableAxisKeys,
	pickAxisConfig,
} from './variable';

/**
 * Plan filenames and faces from metadata. axisKeys limits variable bundles;
 * Omit axisKeys for every published bundle; an empty list selects none.
 */
export const resolveFontFaces = (
	config: FontConfig,
	axisKeys?: VariableAxisKey[],
): FontFace[] => {
	const {
		id,
		family,
		subsets,
		weights,
		styles,
		unicodeRange = {},
		subsetSlices = {},
		variable,
		formats = ['woff2'],
	} = config;

	const faces: FontFace[] = [];
	const familyId = id ?? normalizeKebabCase(family);
	const faceFormats = variable
		? formats.filter((format) => format !== 'ttf')
		: formats;
	const sources = (
		subset: string,
		variant: number | VariableAxisKey,
		style: FontStyle,
		sliceIndex: number,
	) =>
		faceFormats.map((format) => ({
			format,
			filename: generateFontFilename(
				familyId,
				subset,
				variant,
				style,
				sliceIndex,
				format,
			),
		}));

	const slices = subsets.flatMap((subset) => {
		const parts = subsetSlices[subset];
		return parts?.length
			? parts.map(({ id, unicodeRange }) => ({
					subset,
					sliceIndex: id,
					range: unicodeRange,
				}))
			: [{ subset, sliceIndex: 0, range: unicodeRange[subset] ?? '' }];
	});

	if (variable) {
		const requestedAxes = axisKeys ?? getVariableAxisKeys(variable);

		for (const axisKey of requestedAxes) {
			const axisConfig = pickAxisConfig(variable, axisKey);
			const cssWeight = axisConfig.wght
				? formatAxisValue(axisConfig.wght)
				: `${findClosestWeight(weights)}`;

			const stretch = getFaceStretch(axisKey, axisConfig);

			for (const { subset, sliceIndex, range } of slices) {
				for (const style of styles) {
					faces.push({
						subset,
						weight: cssWeight,
						style: getFaceStyle(axisKey, style, axisConfig),
						isVariable: true,
						unicodeRange: range,
						sources: sources(subset, axisKey, style, sliceIndex),
						axisKey,
						stretch,
						sliceIndex,
					});
				}
			}
		}
	} else {
		for (const { subset, sliceIndex, range } of slices) {
			for (const weight of weights) {
				for (const style of styles) {
					faces.push({
						subset,
						weight,
						style,
						isVariable: false,
						unicodeRange: range,
						sources: sources(subset, weight, style, sliceIndex),
						sliceIndex,
					});
				}
			}
		}
	}

	return faces;
};
