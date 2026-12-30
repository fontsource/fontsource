import { copyFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { withFontContext } from '@fontsource-utils/core';
import { compareStrings } from '@fontsource-utils/formats/content';
import {
	type FamilyDistribution,
	type FamilyProvider,
	familyDistributionSchema,
	familySchema,
} from '@fontsource-utils/formats/family';
import type {
	FamilyCandidate,
	FamilyInput,
} from '@fontsource-utils/providers/candidate';
import {
	DistributionSourceError,
	resolveDistributionSources,
} from '@fontsource-utils/providers/distribution';
import { isGoogleSource } from '@fontsource-utils/providers/lifecycle';
import { sourceVariants } from '@fontsource-utils/providers/variants';
import { logger } from '@fontsource-utils/telemetry/logger';

import { pathExists, readJson, writeJson } from '../shared.ts';

// The provider owns the current variants. Keep character policy separate: a
// custom family can have a curated repertoire, Google declares its own.
async function syncDistribution(
	directory: string,
	{ id, family, selectCharacters, axisDefaults }: FamilyCandidate,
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
			axisDefaults,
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
	const baseline = previous ?? output;
	// A move to a fork must not carry over the previous project's payment link.
	if (provider === 'fontsource' && family.project?.donation) {
		const path = join(baseline, 'family.json');
		if (await pathExists(path)) {
			const prior = familySchema.parse(await readJson(path)).project;
			if (prior && prior.repository !== family.project.repository) {
				throw new Error(
					`${id} donation needs review for ${family.project.repository}`,
				);
			}
		}
	}
	const fallbackLicense = join(baseline, 'license.txt');
	if (license === undefined) {
		if (provider !== 'google' || !(await pathExists(fallbackLicense))) {
			throw new Error(
				`${id} has no license file in google/fonts or reviewed registry fallback`,
			);
		}
		const prior = familySchema.parse(
			await readJson(join(baseline, 'family.json')),
		);
		if (!isGoogleSource(prior)) {
			throw new Error(`${id}: no reviewed Google license fallback`);
		}
		if (prior.license.id !== family.license.id) {
			throw new Error(
				`${id} license changed from ${prior.license.id} to ${family.license.id}; review its fallback`,
			);
		}
	}
	const distribution = await syncDistribution(baseline, candidate, onHold);
	if (!distribution) {
		return false;
	}
	await writeJson(join(output, 'distribution.json'), distribution);
	await writeJson(join(output, 'family.json'), family);
	if (license !== undefined) {
		await writeFile(join(output, 'license.txt'), license);
	} else if (previous) {
		await copyFile(fallbackLicense, join(output, 'license.txt'));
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

// Unlike Google Fonts, absent community and icon families stay with their provider.
export async function syncFamilies(
	root: string,
	provider: 'fontsource' | 'google-icons',
	previous: ReadonlySet<string>,
	families: readonly FamilyInput[],
	onHold?: (message: string) => void,
) {
	const current = new Set<string>();
	await withFontContext(async (ctx) => {
		for (const family of families) {
			await acceptFamily(root, provider, await family.inspect(ctx), { onHold });
			current.add(family.id);
		}
	});
	await deprecateFamilies(root, provider, previous.difference(current));
	return [...previous.union(current)].sort(compareStrings);
}

// Keep historical records addressable when a provider withdraws a family.
async function deprecateFamilies(
	root: string,
	provider: FamilyProvider,
	ids: Iterable<string>,
) {
	for (const id of ids) {
		const path = join(root, 'families', provider, id, 'family.json');
		const family = familySchema.parse(await readJson(path));
		// A pinned Google snapshot is not a withdrawn community submission.
		if (provider === 'fontsource' && isGoogleSource(family)) {
			continue;
		}
		if (family.status !== 'deprecated') {
			await writeJson(path, { ...family, status: 'deprecated' });
		}
	}
}
