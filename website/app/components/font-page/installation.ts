import type { FontStyle } from '@fontsource-utils/core/css';

import type { FontPackage } from '@/utils/font-package';
import {
	buildFamilyUsageCSS,
	type FontDisplay,
	indexStaticWeights,
	sharedVariableWeights,
} from './family-use-css';

export function resolveInstallation(
	{ metadata, manifest }: FontPackage,
	{
		isVariable,
		customSetup,
		selectedStyles,
		selectedWeights,
		axisOverride,
		fontDisplay,
	}: {
		isVariable: boolean;
		customSetup: boolean;
		selectedStyles: FontStyle[];
		selectedWeights: number[];
		axisOverride?: string;
		fontDisplay: FontDisplay;
	},
) {
	const { faces, entrypoints } = manifest;
	const {
		style: recommendedStyle,
		weight,
		axisKey,
	} = faces[entrypoints['index.css'][0]];
	const recommendedWeight =
		typeof weight === 'number'
			? weight
			: metadata.weights.includes(400)
				? 400
				: (metadata.weights[0] ?? 400);
	const axes = new Set(isVariable ? faces.map((face) => face.axisKey) : []);
	const availableAxes = [...axes].filter((key) => key !== undefined);
	const defaultAxis = axisKey ?? availableAxes[0];

	const selectedAxis = customSetup && axisOverride ? axisOverride : defaultAxis;
	const availableStyles = metadata.styles
		.filter(
			(style) =>
				!isVariable ||
				faces.some(
					(face) => face.axisKey === selectedAxis && face.style === style,
				),
		)
		.sort((a, b) => Number(b === 'normal') - Number(a === 'normal'));
	const weightsFor =
		!isVariable && (customSetup || typeof weight !== 'number')
			? indexStaticWeights(faces)
			: undefined;
	const singleStyle =
		customSetup &&
		availableStyles.length > 1 &&
		(weightsFor
			? !weightsFor(availableStyles).length
			: !sharedVariableWeights(faces, selectedAxis, availableStyles));
	const chosenStyles = availableStyles.filter((style) =>
		selectedStyles.includes(style),
	);
	const defaultStyle = availableStyles.includes(recommendedStyle)
		? recommendedStyle
		: availableStyles[0];
	const styles =
		customSetup && chosenStyles.length
			? singleStyle
				? chosenStyles.slice(0, 1)
				: chosenStyles
			: [defaultStyle ?? recommendedStyle];
	const availableWeights = weightsFor?.(styles) ?? metadata.weights;
	const chosenWeights = availableWeights.filter((weight) =>
		selectedWeights.includes(weight),
	);
	const weights =
		customSetup && chosenWeights.length
			? chosenWeights
			: availableWeights.includes(recommendedWeight)
				? [recommendedWeight]
				: availableWeights.slice(0, 1);

	const [primaryStyle] = styles;
	const primaryWeight = weights[0] ?? recommendedWeight;
	const isDefaultSetup =
		styles.length === 1 &&
		primaryStyle === recommendedStyle &&
		fontDisplay === 'swap' &&
		(isVariable
			? selectedAxis === defaultAxis
			: weights.length === 1 && weights[0] === recommendedWeight);
	const bounds = isVariable
		? sharedVariableWeights(faces, selectedAxis, styles)
		: undefined;
	const minWeight = bounds?.min ?? primaryWeight;
	const maxWeight = bounds?.max ?? primaryWeight;

	const variableWeightRange =
		minWeight < maxWeight ? `${minWeight}–${maxWeight}` : undefined;
	const usageCSS = buildFamilyUsageCSS(
		metadata,
		isVariable,
		Math.min(maxWeight, Math.max(minWeight, primaryWeight)),
		primaryStyle,
	);
	return {
		availableAxes,
		availableStyles,
		availableWeights,
		styles,
		weights,
		singleStyle,
		selectedAxis,
		isDefaultSetup,
		primaryStyle,
		primaryWeight,
		minWeight,
		variableWeightRange,
		usageCSS,
	};
}
