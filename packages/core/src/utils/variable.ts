import type { FontStyle, VariableAxisConfig, VariableAxisKey } from '../types';
import { formatSlantValue, formatStretchValue } from './style';

const STANDARD_VARIABLE_AXES = new Set([
	'wght',
	'wdth',
	'slnt',
	'opsz',
	'ital',
]);
// Italic is implicit in each published bundle, never a standalone axis key.
const activeAxes = (config: VariableAxisConfig) =>
	Object.keys(config).filter((key) => key !== 'ital' && config[key]);

/**
 * Pick the default published axis key for a variable family.
 */
export const determineAxisKey = (
	variableConfig: VariableAxisConfig,
): VariableAxisKey => {
	const active = activeAxes(variableConfig);

	if (active.length <= 1) {
		return active[0] ?? 'wght';
	}

	return active.every((axis) => STANDARD_VARIABLE_AXES.has(axis))
		? 'standard'
		: 'full';
};

/**
 * Return every published axis key from a variable font config.
 */
export const getVariableAxisKeys = (
	variableConfig: VariableAxisConfig,
): VariableAxisKey[] => {
	const direct = activeAxes(variableConfig);
	const axisKeys = new Set(direct);
	const standardCount = direct.filter((key) =>
		STANDARD_VARIABLE_AXES.has(key),
	).length;

	if (standardCount > 1) {
		axisKeys.add('standard');
	}

	if (standardCount < direct.length) {
		axisKeys.add('full');
	}

	return Array.from(axisKeys);
};

/** Return the published CSS `font-style` for one axis key variant. */
export const getFaceStyle = (
	axisKey: VariableAxisKey,
	style: FontStyle,
	variableConfig: VariableAxisConfig,
): FontStyle => {
	const includesSlant =
		axisKey === 'slnt' || axisKey === 'standard' || axisKey === 'full';

	if (includesSlant && variableConfig.slnt) {
		return `oblique ${formatSlantValue(variableConfig.slnt)}`;
	}

	return style;
};

/** Return the published CSS `font-stretch` for one axis key variant. */
export const getFaceStretch = (
	axisKey: VariableAxisKey,
	variableConfig: VariableAxisConfig,
): string | null => {
	const includesStretch =
		axisKey === 'wdth' || axisKey === 'standard' || axisKey === 'full';

	if (includesStretch && variableConfig.wdth) {
		return formatStretchValue(variableConfig.wdth);
	}

	return null;
};

/** Filter a variable config to only the axes relevant to `axisKey`. */
export const pickAxisConfig = (
	variableConfig: VariableAxisConfig,
	axisKey: VariableAxisKey,
): VariableAxisConfig => {
	if (axisKey === 'full') {
		return { ...variableConfig };
	}

	const allowed =
		axisKey === 'standard'
			? STANDARD_VARIABLE_AXES
			: new Set(['wght', 'ital', axisKey]);

	return Object.fromEntries(
		Object.entries(variableConfig).filter(
			([key, axis]) => Boolean(axis) && allowed.has(key),
		),
	);
};

/**
 * Select the smallest published bundle for metadata axis tags.
 * Callers supply distinct tags with their original OpenType casing.
 */
export const selectVariableAxisKey = (
	variableConfig: VariableAxisConfig,
	selectedAxes: readonly string[],
): VariableAxisKey => {
	const published = getVariableAxisKeys(variableConfig);
	const defaultKey = determineAxisKey(variableConfig);
	// Weight and italic are implicit in the other published bundles.
	const axes = selectedAxes.filter((axis) => axis !== 'ital');
	const firstAxis = axes[0];
	if (firstAxis === undefined) {
		return defaultKey;
	}
	if (axes.length === 1) {
		return published.includes(firstAxis) ? firstAxis : defaultKey;
	}

	const extraAxes = axes.filter((axis) => axis !== 'wght');
	const extra = extraAxes[0];
	if (
		extra !== undefined &&
		extraAxes.length === 1 &&
		published.includes(extra)
	) {
		return extra;
	}
	if (
		axes.every((axis) => STANDARD_VARIABLE_AXES.has(axis)) &&
		published.includes('standard')
	) {
		return 'standard';
	}
	return published.includes('full') ? 'full' : defaultKey;
};
