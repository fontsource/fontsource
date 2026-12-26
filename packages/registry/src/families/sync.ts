import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
	type FamilyDistribution,
	type FamilyProvider,
	familyDistributionSchema,
	familySchema,
} from '@fontsource-utils/formats/family';
import type { FamilyCandidate } from '@fontsource-utils/providers/candidate';
import {
	DistributionSourceError,
	resolveDistributionSources,
} from '@fontsource-utils/providers/distribution';
import { sourceVariants } from '@fontsource-utils/providers/variants';
import { logger } from '@fontsource-utils/telemetry/logger';

import { pathExists, readJson, writeJson } from '../shared.ts';

// The provider owns the current variants. Keep character policy separate: a
// custom family can have a curated repertoire, Google declares its own.
async function syncDistribution(
	directory: string,
	{ id, family, selectCharacters }: FamilyCandidate,
	onHold?: (message: string) => void,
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
			logger.warn('Retaining previous distribution', {
				operation: 'registry.sync',
				fontId: id,
				reason: error.message,
			});
		}
		return undefined;
	}
}

export async function acceptFamily(
	root: string,
	provider: FamilyProvider,
	candidate: FamilyCandidate,
	{
		previous,
		onHold,
	}: { previous?: string; onHold?: (message: string) => void } = {},
): Promise<boolean> {
	const { id, family, license, icons, description, article } = candidate;
	const output = join(root, 'families', provider, id);
	if (license === undefined) {
		if (
			provider !== 'google' ||
			!(await pathExists(join(output, 'license.txt')))
		) {
			throw new Error(
				`${id} has no license file in google/fonts or reviewed registry fallback`,
			);
		}
		const prior = familySchema.parse(
			await readJson(join(output, 'family.json')),
		);
		if (prior.license.id !== family.license.id) {
			throw new Error(
				`${id} license changed from ${prior.license.id} to ${family.license.id}; review its fallback`,
			);
		}
	}
	const distribution = await syncDistribution(
		previous ?? output,
		candidate,
		onHold,
	);
	if (!distribution) {
		return false;
	}
	await writeJson(join(output, 'distribution.json'), distribution);
	await writeJson(join(output, 'family.json'), family);
	if (license !== undefined) {
		await writeFile(join(output, 'license.txt'), license);
	}
	if (icons) {
		await writeJson(join(output, 'icons.json'), icons);
	} else {
		await rm(join(output, 'icons.json'), { force: true });
	}
	for (const [filename, text] of [
		['description.en-US.md', description],
		['article.en-US.md', article],
	] as const) {
		const path = join(output, filename);
		if (text === undefined) {
			await rm(path, { force: true });
		} else {
			await writeFile(path, text);
		}
	}
	return true;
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
