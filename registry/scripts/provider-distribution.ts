import { join } from 'node:path';

import { consola } from 'consola';

import {
	type Family,
	type FamilyDistribution,
	familyDistributionSchema,
} from './schema.ts';
import { compareStrings, pathExists, readJson } from './shared.ts';
import {
	DistributionSourceError,
	publishedAxisKeys,
	validateDistributionResolution,
} from './validator.ts';

const STATIC_WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];

type StaticVariant = NonNullable<FamilyDistribution['static']>[number];
type VariableVariant = NonNullable<FamilyDistribution['variable']>[number];
const sourceVariants = (sources: Family['sources']) => {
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

		for (const axisKey of publishedAxisKeys(source.inspection)) {
			for (const style of styles) {
				variableVariants.set(`${axisKey.toLowerCase()}:${style}`, {
					axisKey,
					style,
				});
			}
		}
	}
	const staticEntries = [...staticVariants.values()].sort(
		(a, b) => a.weight - b.weight || compareStrings(a.style, b.style),
	);
	const variableEntries = [...variableVariants.values()].sort(
		(a, b) =>
			compareStrings(a.axisKey.toLowerCase(), b.axisKey.toLowerCase()) ||
			compareStrings(a.style, b.style),
	);
	return {
		...(staticEntries.length ? { static: staticEntries } : {}),
		...(variableEntries.length ? { variable: variableEntries } : {}),
	};
};

type Characters = FamilyDistribution['characters'];

// The provider owns the current variants. Keep character policy separate: a
// custom family can have a curated repertoire, Google declares its own.
export async function syncDistribution(
	directory: string,
	id: string,
	family: Family,
	characters: (previous: Characters) => Characters = (previous) => previous,
	warn: (message: string) => void = (message) => consola.warn(message),
): Promise<FamilyDistribution | undefined> {
	const path = join(directory, 'distribution.json');
	const existing = await pathExists(join(directory, 'family.json'));
	const previous =
		existing || (await pathExists(path))
			? familyDistributionSchema.parse(await readJson(path)).characters
			: 'all';
	const distribution = familyDistributionSchema.parse({
		...sourceVariants(family.sources),
		characters: characters(previous),
	});
	try {
		validateDistributionResolution(distribution, family, id);
		return distribution;
	} catch (error) {
		// Never guess between competing sources or write a partial family.
		if (!existing || !(error instanceof DistributionSourceError)) {
			throw error;
		}
		warn(`Retaining previous ${id}: ${error.message}`);
		return undefined;
	}
}
