import type {
	CharacterSetSettings,
	FamilySettings,
	SubsetAxisSetting,
} from '@glypht/bundler-utils';
import type { FontRef, StyleValues } from '@glypht/core';

import { inspectColorSource } from './color/inspect';
import { inspectFontAxes } from './inspection/axes';
import type { FontBuildTarget, FontStyle } from './types';
import {
	extractStyleValue,
	formatSlantValue,
	formatStyle,
} from './utils/style';
import { pickAxisConfig } from './utils/variable';

const VARIABLE_STYLE_AXIS_MAP: Partial<Record<string, keyof StyleValues>> = {
	wght: 'weight',
	wdth: 'width',
	ital: 'italic',
	slnt: 'slant',
};

/** Convert Glypht style values into Fontsource weight/style metadata. */
export const extractFontStyle = (
	styleValues: StyleValues,
): { weight: number; style: FontStyle } => {
	const weight = extractStyleValue(styleValues.weight);
	const italicValue = extractStyleValue(styleValues.italic);
	const slantValue = extractStyleValue(styleValues.slant);

	if (italicValue > 0) {
		return { weight, style: 'italic' };
	}

	if (slantValue !== 0) {
		const style: FontStyle = `oblique ${formatSlantValue({
			min: slantValue,
			max: slantValue,
		})}`;

		return { weight, style };
	}

	return { weight, style: 'normal' };
};

export function inspectSource(fonts: FontRef[], data: Uint8Array) {
	const [font] = fonts;
	if (!font || fonts.length !== 1) {
		throw new Error('Expected one face per build source');
	}
	const sourceAxes = inspectFontAxes(font);
	return {
		font,
		sourceAxes,
		fixedOutline: sourceAxes.length === 0,
		color: inspectColorSource(data),
	};
}

export type TargetSettings = FamilySettings & { enableSubsetting: true };

// Static targets pin all axes. Only their original defaults match fixed SVG paths.
export function atDefaultAxes(
	source: ReturnType<typeof inspectSource>,
	settings: TargetSettings,
) {
	return source.sourceAxes.every(({ tag, default: value }) => {
		const key = VARIABLE_STYLE_AXIS_MAP[tag];
		const axis = key ? settings.styleValues?.[key] : settings.axes?.[tag];
		return axis?.type === 'single' && axis.value === value;
	});
}

export function targetSettings(
	{ font, sourceAxes, fixedOutline }: ReturnType<typeof inspectSource>,
	target: FontBuildTarget,
	includeCharacters: CharacterSetSettings[] | 'all',
	features: Record<string, boolean> = {},
	defaultOpticalSize?: number,
): TargetSettings {
	const sourceWeight = font.styleValues.weight;

	if (target.type === 'static') {
		const [min, max] = fixedOutline
			? [1, 1000] // CSS weight descriptor, not an axis coordinate.
			: sourceWeight.type === 'variable'
				? [sourceWeight.value.min, sourceWeight.value.max]
				: [sourceWeight.value, sourceWeight.value];
		if (!(target.weight >= min && target.weight <= max)) {
			throw new Error(
				`Source does not support requested weight ${target.weight}`,
			);
		}
	}

	const styleValues: Partial<Record<keyof StyleValues, SubsetAxisSetting>> =
		Object.fromEntries<SubsetAxisSetting>(
			Object.entries(font.styleValues).map(([key, value]) => [
				key,
				{ type: 'single', value: extractStyleValue(value) },
			]),
		);
	if (target.type === 'static' && sourceWeight.type === 'variable') {
		styleValues.weight = { type: 'single', value: target.weight };
	}
	const { italic, slant } = font.styleValues;
	if (italic.type === 'variable') {
		styleValues.italic = {
			type: 'single',
			value: target.style === 'italic' ? italic.value.max : 0,
		};
	} else if (slant.type === 'variable') {
		const { min, max, defaultValue } = slant.value;
		const upright = min <= 0 && max >= 0 ? 0 : defaultValue;
		const tilted =
			Math.abs(min - upright) > Math.abs(max - upright) ? min : max;
		styleValues.slant = {
			type: 'single',
			value: target.style === 'normal' ? upright : tilted,
		};
	} else if (
		!fixedOutline &&
		formatStyle(extractFontStyle(font.styleValues).style) !==
			formatStyle(target.style)
	) {
		throw new Error(`Source does not support requested style ${target.style}`);
	}
	const axisConfig =
		target.type === 'variable'
			? pickAxisConfig(target.axes, target.axisKey)
			: undefined;
	const axes: Record<string, SubsetAxisSetting> = {};
	// Glypht preserves unspecified axes. Pin defaults before retaining the requested bundle.
	for (const axis of font.axes) {
		let value = axis.defaultValue;
		if (
			axis.tag === 'opsz' &&
			!axisConfig?.opsz &&
			defaultOpticalSize !== undefined
		) {
			value = defaultOpticalSize;
			if (!(axis.min <= value && value <= axis.max)) {
				throw new Error(
					`Source does not support requested optical size ${value}`,
				);
			}
		}
		axes[axis.tag] = { type: 'single', value };
	}
	for (const [tag, range] of Object.entries(axisConfig ?? {})) {
		if (!range) {
			continue;
		}
		const sourceAxis = sourceAxes.find((axis) => axis.tag === tag);
		const min = Number(range.min);
		const max = Number(range.max);
		if (
			!sourceAxis ||
			!Number.isFinite(min) ||
			!Number.isFinite(max) ||
			min > max ||
			min < sourceAxis.min ||
			max > sourceAxis.max
		) {
			throw new Error(
				`Source does not support requested ${tag} range ${min} ${max}`,
			);
		}
		const setting: SubsetAxisSetting = {
			type: 'variable',
			value: { min, max },
		};
		const key = VARIABLE_STYLE_AXIS_MAP[tag];
		if (key) {
			styleValues[key] = setting;
		} else {
			axes[tag] = setting;
		}
	}
	return {
		// Each target binds exactly one face; no family grouping or shared style inference.
		fonts: [{ font }],
		enableSubsetting: true,
		styleValues,
		axes,
		// Glypht/HarfBuzz defaults retain shaping features and drop discretionary
		// alternates. An empty override is intentional, not "keep all features".
		features,
		includeCharacters,
	};
}
