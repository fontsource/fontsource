import {
	getVariableAxisKeys,
	type VariableAxisConfig,
} from '@fontsource-utils/core';
import type { Family, FamilyDistribution } from './schema.ts';
import { compareStrings } from './shared.ts';

const STATIC_WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];

export const initialVariants = (sources: Family['sources']) => {
	const staticVariants = new Map<
		string,
		NonNullable<FamilyDistribution['static']>[number]
	>();
	const variableVariants = new Map<
		string,
		NonNullable<FamilyDistribution['variable']>[number]
	>();

	for (const source of sources) {
		if (source.inspection.axes.length === 0) {
			const { weight, style } = source.inspection;
			const variant =
				source.variant ??
				(typeof weight === 'number' && style !== 'oblique'
					? { weight, style }
					: undefined);
			if (variant)
				staticVariants.set(`${variant.weight}:${variant.style}`, variant);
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
	const staticEntries = Array.from(staticVariants.values()).toSorted(
		(left, right) =>
			left.weight - right.weight || compareStrings(left.style, right.style),
	);
	const variableEntries = Array.from(variableVariants.values()).toSorted(
		(left, right) =>
			compareStrings(left.axisKey.toLowerCase(), right.axisKey.toLowerCase()) ||
			compareStrings(left.style, right.style),
	);
	return {
		...(staticEntries.length > 0 ? { static: staticEntries } : {}),
		...(variableEntries.length > 0 ? { variable: variableEntries } : {}),
	};
};
