import { join } from 'node:path';

import { withFontContext } from '@fontsource-utils/core';
import type { Taxonomy } from '@fontsource-utils/formats/family';
import type { GitSnapshot } from '@fontsource-utils/providers/candidate';
import { readGoogle } from '@fontsource-utils/providers/google';
import { logger } from '@fontsource-utils/telemetry/logger';

import { acceptFamily } from '../families/sync.ts';
import { writeJson } from '../shared.ts';

export const generateGoogle = async (
	snapshot: GitSnapshot,
	root: string,
	community: ReadonlySet<string>,
	taxonomy: Taxonomy,
	definitions: ReadonlySet<string>,
	retired: ReadonlySet<string> = new Set(),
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

	const familyIds = new Set<string>();
	const heldMigrations: string[] = [];
	await withFontContext(async (ctx) => {
		for (const [index, { id, inspect }] of families.entries()) {
			if (retired.has(id)) {
				familyIds.add(id);
				continue;
			}
			const migrating = community.has(id);
			const accepted = await acceptFamily(root, 'google', await inspect(ctx), {
				previous: migrating
					? join(root, 'families', 'fontsource', id)
					: undefined,
				onHold: (message) => warnings.variants.push(message),
			});
			if (!accepted && migrating) {
				heldMigrations.push(id);
			} else {
				familyIds.add(id);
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

	await writeJson(join(root, 'axes.json'), axes);
	return {
		ids: familyIds,
		heldMigrations,
		matchLanguages,
	};
};
