import { join } from 'node:path';

import { withFontContext } from '@fontsource-utils/core';
import { compareStrings } from '@fontsource-utils/formats/content';
import type { Taxonomy } from '@fontsource-utils/formats/family';
import type { GitSnapshot } from '@fontsource-utils/providers/candidate';
import { readGoogle } from '@fontsource-utils/providers/google';
import { logger } from '@fontsource-utils/telemetry/logger';

import { acceptFamily, deprecateMissing } from '../families/sync.ts';
import { pathExists, writeJson } from '../shared.ts';

export const generateGoogle = async (
	snapshot: GitSnapshot,
	root: string,
	previousFamilyIds: readonly string[],
	taxonomy: Taxonomy,
	definitions: ReadonlySet<string>,
	onWarning?: (report: string) => Promise<void>,
) => {
	const {
		families,
		axes,
		unknownLanguages,
		languageCatalog,
		matchLanguages,
		warnings,
	} = readGoogle(snapshot, taxonomy, definitions);
	if (unknownLanguages.length > 0) {
		logger.warn('Ignoring stale Google language references', {
			operation: 'registry.sync',
			languages: unknownLanguages.join(', '),
		});
	}
	await writeJson(join(root, 'languages.json'), languageCatalog);

	const familyIds = new Set(previousFamilyIds);
	const heldMigrations: string[] = [];
	await withFontContext(async (ctx) => {
		for (const [index, { id, inspect }] of families.entries()) {
			const isNew = !familyIds.has(id);
			const previous = join(root, 'families', 'fontsource', id);
			const migrating =
				isNew && (await pathExists(join(previous, 'family.json')));
			const accepted = await acceptFamily(root, 'google', await inspect(ctx), {
				previous: migrating ? previous : undefined,
				onHold: (message) => warnings.variants.push(message),
			});
			if (accepted) {
				familyIds.add(id);
			} else if (isNew) {
				heldMigrations.push(id);
			}
			const processed = index + 1;
			if (processed % 100 === 0) {
				logger.info('Processed Google font families', {
					operation: 'registry.sync',
					provider: 'google',
					processed,
					total: families.length,
				});
			}
		}
	});

	for (const [title, messages] of [
		['Google distribution reconciliation', warnings.variants],
		['Google subset reconciliation', warnings.subsets],
	] as const) {
		if (!messages.length) {
			continue;
		}
		const report = `${title}:\n${messages.map((message) => `- ${message}`).join('\n')}\n\n`;
		logger.warn(title, {
			operation: 'registry.reconcile',
			count: messages.length,
			details: onWarning ? undefined : messages.join('\n'),
		});
		await onWarning?.(report);
	}

	await deprecateMissing(
		root,
		'google',
		previousFamilyIds,
		new Set(families.map(({ id }) => id)),
	);
	await writeJson(join(root, 'axes.json'), axes);
	return {
		ids: Array.from(familyIds).toSorted(compareStrings),
		heldMigrations,
		matchLanguages,
	};
};
