import {
	getVariableAxisKeys,
	type VariableAxisConfig,
} from '@fontsource-utils/core';

import type { Family, FamilyDistribution } from './schema.ts';
import { compareStrings } from './shared.ts';

const STATIC_WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];

type StaticVariant = NonNullable<FamilyDistribution['static']>[number];
type VariableVariant = NonNullable<FamilyDistribution['variable']>[number];
export type Variant = StaticVariant | VariableVariant;

export const distributionVariants = (variants: Variant[]) => {
	const staticEntries = variants
		.filter((v) => 'weight' in v)
		.sort((a, b) => a.weight - b.weight || compareStrings(a.style, b.style));
	const variableEntries = variants
		.filter((v) => 'axisKey' in v)
		.sort(
			(a, b) =>
				compareStrings(a.axisKey.toLowerCase(), b.axisKey.toLowerCase()) ||
				compareStrings(a.style, b.style),
		);
	return {
		...(staticEntries.length ? { static: staticEntries } : {}),
		...(variableEntries.length ? { variable: variableEntries } : {}),
	};
};

export const initialVariants = (sources: Family['sources']) => {
	const staticVariants = new Map<string, StaticVariant>();
	const variableVariants = new Map<string, VariableVariant>();

	for (const source of sources) {
		if (source.inspection.axes.length === 0) {
			const { weight, style } = source.inspection;
			const variant =
				source.variant ??
				(typeof weight === 'number' && style !== 'oblique'
					? { weight, style }
					: undefined);
			if (variant) {
				staticVariants.set(`${variant.weight}:${variant.style}`, variant);
			}
			continue;
		}

		const italic = source.inspection.axes.find(
			(axis) => axis.tag.toLowerCase() === 'ital',
		);
		const styles: Array<'normal' | 'italic'> =
			italic && italic.min <= 0 && italic.max >= 1
				? ['italic', 'normal']
				: [source.inspection.style === 'italic' ? 'italic' : 'normal'];
		const weight = source.inspection.weight;
		const weights =
			typeof weight === 'number'
				? [weight]
				: STATIC_WEIGHTS.filter(
						(value) => value >= weight.min && value <= weight.max,
					);
		for (const value of weights) {
			for (const style of styles) {
				staticVariants.set(`${value}:${style}`, { weight: value, style });
			}
		}

		const axes: VariableAxisConfig = Object.fromEntries(
			source.inspection.axes.map((axis) => [
				axis.tag,
				{ min: axis.min, max: axis.max, default: axis.default },
			]),
		);
		for (const axisKey of getVariableAxisKeys(axes)) {
			for (const style of styles) {
				variableVariants.set(`${axisKey.toLowerCase()}:${style}`, {
					axisKey,
					style,
				});
			}
		}
	}
	return distributionVariants([
		...staticVariants.values(),
		...variableVariants.values(),
	]);
};
