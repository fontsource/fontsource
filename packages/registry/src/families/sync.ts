import { join } from 'node:path';

import {
	type Family,
	type FamilyDistribution,
	type FamilyProvider,
	familyDistributionSchema,
	familySchema,
} from '@fontsource-utils/formats/family';

import { pathExists, readJson, writeJson } from '../shared.ts';
import {
	DistributionSourceError,
	resolveDistributionSources,
} from './distribution.ts';
import { sourceVariants } from './variants.ts';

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
	let previous: FamilyDistribution | undefined;
	if (existing || (await pathExists(path))) {
		previous = familyDistributionSchema.parse(await readJson(path));
	}
	const characters = previous?.characters ?? 'all';
	const variants = sourceVariants(family.sources);
	try {
		const missing = previous?.omitExtra?.find((kind) => !variants[kind]);
		if (missing) {
			throw new DistributionSourceError(
				`omitExtra references the removed ${missing} package`,
			);
		}
		const distribution = familyDistributionSchema.parse({
			...variants,
			characters: selectCharacters ? selectCharacters(characters) : characters,
			omitExtra: previous?.omitExtra,
		});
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
			const { logger } = await import('@fontsource-utils/telemetry/logger');
			logger.warn('Retaining previous distribution', {
				operation: 'registry.sync',
				fontId: id,
				reason: error.message,
			});
		}
		return undefined;
	}
}

export async function writeFamilyRecord(
	output: string,
	family: Family,
	distribution: FamilyDistribution,
) {
	await writeJson(join(output, 'distribution.json'), distribution);
	await writeJson(join(output, 'family.json'), family);
}

// Keep historical records addressable when a provider withdraws a family.
export async function deprecateMissing(
	root: string,
	provider: FamilyProvider,
	previous: readonly string[],
	current: Pick<ReadonlySet<string>, 'has'>,
) {
	for (const id of previous) {
		if (current.has(id)) {
			continue;
		}
		const path = join(root, 'families', provider, id, 'family.json');
		const family = familySchema.parse(await readJson(path));
		if (family.status !== 'deprecated') {
			await writeJson(path, { ...family, status: 'deprecated' });
		}
	}
}
