import { join } from 'node:path';

import type { DeprecationRegistry } from '@fontsource-utils/formats/family';
import { packageKinds } from '@fontsource-utils/formats/package-kinds';
import { packageName } from '@fontsource-utils/formats/package-name';
import {
	PublicationIndexSchema,
	type PublishedPackages,
} from '@fontsource-utils/formats/published-packages';
import {
	readDeprecations,
	readJson,
	retiredIds,
} from '@fontsource-utils/registry/data';
import { logger } from '@fontsource-utils/telemetry/logger';

import { retirementMessage } from './npm.ts';

export function planDeprecations(
	entries: DeprecationRegistry,
	published: PublishedPackages,
) {
	const plan: { name: string; message: string }[] = [];
	for (const id of retiredIds(entries)) {
		const targets = entries[id].replacements ?? [];
		const missing = targets.filter((target) => !published[target]);
		if (missing.length) {
			// The successor may be a first release in this same batch.
			logger.warn('Deferring npm warning until successors are published', {
				operation: 'release.deprecate',
				id,
				missing: missing.join(', '),
			});
			continue;
		}
		const names = targets.map((target) =>
			packageName(target, published[target].variable ? 'variable' : 'static'),
		);
		for (const kind of packageKinds) {
			if (!published[id]?.[kind]) {
				continue;
			}
			plan.push({
				name: packageName(id, kind),
				message: retirementMessage(id, names),
			});
		}
	}
	return plan;
}

// Produce reviewable data only. No npm credentials or registry writes.
if (import.meta.main) {
	const [directory] = process.argv.slice(2);
	if (!directory) {
		throw new Error('Expected a font-files checkout');
	}
	const published = PublicationIndexSchema.parse(
		await readJson(join(directory, 'metadata/published.json')),
	);
	console.log(
		JSON.stringify(
			planDeprecations(await readDeprecations(), published),
			null,
			2,
		),
	);
}
