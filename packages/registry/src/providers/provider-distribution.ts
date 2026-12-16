import { join } from 'node:path';

import {
	DistributionSourceError,
	publishedAxisKeys,
	resolveDistributionSources,
} from '../families/distribution.ts';
import {
	type Family,
	type FamilyDistribution,
	type FamilySource,
	familyDistributionSchema,
} from '../families/schema.ts';
import { compareStrings, pathExists, readJson } from '../shared.ts';

const STATIC_WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];

type StaticVariant = NonNullable<FamilyDistribution['static']>[number];
type VariableVariant = NonNullable<FamilyDistribution['variable']>[number];

function variableStyles({
	axes,
	style,
}: FamilySource['inspection']): Array<'normal' | 'italic'> {
	const italic = axes.find((axis) => axis.tag.toLowerCase() === 'ital');
	// One variable file can supply both styles, even when its default is upright.
	if (italic && italic.min <= 0 && italic.max >= 1) {
		return ['italic', 'normal'];
	}
	return [style === 'italic' ? 'italic' : 'normal'];
}

export const sourceVariants = (sources: Family['sources']) => {
	const staticVariants = new Map<string, StaticVariant>();
	const variableVariants = new Map<string, VariableVariant>();

	for (const source of sources) {
		const { axes, weight, style } = source.inspection;
		if (axes.length === 0) {
			// A provider's declared variant takes precedence over embedded metadata.
			let variant = source.variant;
			if (!variant && typeof weight === 'number' && style !== 'oblique') {
				variant = { weight, style };
			}
			if (variant) {
				staticVariants.set(`${variant.weight}:${variant.style}`, variant);
			}
			continue;
		}

		const styles = variableStyles(source.inspection);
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
	{
		selectCharacters,
		onHold,
	}: {
		selectCharacters?: (previous: Characters) => Characters;
		onHold?: (message: string) => void;
	} = {},
): Promise<FamilyDistribution | undefined> {
	const path = join(directory, 'distribution.json');
	const existing = await pathExists(join(directory, 'family.json'));
	// Only new families may default to full coverage. A missing distribution
	// on an existing family could hide a curated character selection.
	let previous: Characters = 'all';
	if (existing || (await pathExists(path))) {
		previous = familyDistributionSchema.parse(await readJson(path)).characters;
	}
	const distribution = familyDistributionSchema.parse({
		...sourceVariants(family.sources),
		characters: selectCharacters ? selectCharacters(previous) : previous,
	});
	try {
		resolveDistributionSources(distribution, family, id);
		return distribution;
	} catch (error) {
		// Never guess between competing sources or write a partial family.
		if (!existing || !(error instanceof DistributionSourceError)) {
			throw error;
		}
		const message = `Retaining previous ${id}: ${error.message}`;
		if (onHold) {
			onHold(message);
		} else {
			const { consola } = await import('consola');
			consola.warn(message);
		}
		return undefined;
	}
}
