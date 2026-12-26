import { mkdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';

import { familyDistributionSchema } from '@fontsource-utils/formats/family';
import type { planOwnership } from '@fontsource-utils/providers/lifecycle';
import { preserveGoogleCoverage } from '@fontsource-utils/providers/policy';
import { logger } from '@fontsource-utils/telemetry/logger';

import { readJson, writeJson } from '../shared.ts';

export async function applyOwnership(
	root: string,
	{ promoted, withdrawn }: ReturnType<typeof planOwnership>,
) {
	const directory = join(root, 'families');
	const community = join(directory, 'fontsource');
	for (const id of promoted) {
		await rm(join(community, id), { recursive: true });
		logger.info('Migrated family from Fontsource to Google', {
			operation: 'registry.migrate',
			fontId: id,
		});
	}
	if (withdrawn.size) {
		await mkdir(community, { recursive: true });
	}
	// Preserve the whole last accepted record until a valid submission replaces it.
	for (const id of withdrawn) {
		const source = join(directory, 'google', id);
		const path = join(source, 'distribution.json');
		const distribution = familyDistributionSchema.parse(await readJson(path));
		await writeJson(path, preserveGoogleCoverage(distribution));
		await rename(source, join(community, id));
		logger.info('Migrated family from Google to Fontsource', {
			operation: 'registry.migrate',
			fontId: id,
		});
	}
}
