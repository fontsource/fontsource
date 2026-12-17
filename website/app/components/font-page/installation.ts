import type { FontStyle } from '@fontsource-utils/core/css';

import type { FontPackage } from '@/utils/font-package';
import {
	buildFamilyUsageCSS,
	type FontDisplay,
	sharedVariableWeights,
	staticWeights,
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
	const faces = manifest?.faces ?? [];
	const rootFace = manifest && faces[manifest.entrypoints['index.css'][0]];
	const recommendedStyle =
		rootFace?.style ??
		(metadata.styles.includes('normal') ? 'normal' : metadata.styles[0]);
	const recommendedWeight =
		typeof rootFace?.weight === 'number'
			? rootFace.weight
			: metadata.weights.includes(400)
				? 400
				: (metadata.weights[0] ?? 400);
	const availableAxes = [
		...new Set(faces.flatMap(({ axisKey }) => (axisKey ? [axisKey] : []))),
	];
	const defaultAxis = rootFace?.axisKey ?? availableAxes[0];

	const selectedAxis = customSetup
		? (axisOverride ?? defaultAxis)
		: defaultAxis;
	const availableStyles = metadata.styles
		.filter((style) =>
			faces.some(
				(face) => face.axisKey === selectedAxis && face.style === style,
			),
		)
		.sort((a, b) => Number(b === 'normal') - Number(a === 'normal'));
	const singleStyle =
		availableStyles.length > 1 &&
		(isVariable
			? !sharedVariableWeights(faces, selectedAxis, availableStyles)
			: !staticWeights(faces, availableStyles).length);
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
	const availableWeights = isVariable
		? metadata.weights
		: staticWeights(faces, styles);
	const chosenWeights = availableWeights.filter((weight) =>
		selectedWeights.includes(weight),
	);
	const weights =
		customSetup && chosenWeights.length
			? chosenWeights
			: availableWeights.includes(recommendedWeight)
				? [recommendedWeight]
				: availableWeights.slice(0, 1);

	const primaryStyle = styles[0] ?? recommendedStyle;
	const primaryWeight = weights[0] ?? recommendedWeight;
	const isDefaultSetup =
		styles.length === 1 &&
		styles[0] === recommendedStyle &&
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
	const usageCSS = !manifest
		? buildFamilyUsageCSS(metadata, isVariable)
		: buildFamilyUsageCSS(
				metadata,
				isVariable,
				isVariable
					? Math.min(maxWeight, Math.max(minWeight, primaryWeight))
					: primaryWeight,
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
