import { join } from 'node:path';

import type { PublishedPackages } from '@fontsource-utils/formats/published-packages';
import {
	readDeprecations,
	readJson,
	retiredIds,
} from '@fontsource-utils/registry/data';
import { logger } from '@fontsource-utils/telemetry/logger';
import fastq from 'fastq';

import { publishedFamily, publishedFields } from './family.ts';
import { type Registry, readRegistry, readStats } from './inputs.ts';
import {
	type CatalogMode,
	catalogPackages,
	readPackages,
} from './publication.ts';
import { searchRecord } from './search.ts';
import { stageViews } from './snapshots.ts';

export async function buildRecord(
	id: string,
	versions: PublishedPackages[string],
	registry: Registry,
	downloads: number,
	index: number,
	mode: CatalogMode,
) {
	const { outputs, origin } = await readPackages(id, versions, mode);
	const fields = publishedFields(outputs);
	return {
		record: searchRecord(id, fields, registry, downloads, index),
		font: origin
			? publishedFamily(outputs, origin, fields, registry.axes)
			: undefined,
	};
}

export async function buildCatalog(input: string, mode: CatalogMode) {
	const registry = await readRegistry();
	const published = catalogPackages(
		await readJson(join(input, 'published.json')),
	);
	const ids = Object.keys(published);
	const missing = ids.filter((id) => !registry.families.has(id));
	if (missing.length) {
		logger.warn('Retaining published families with empty facets', {
			operation: 'registry.search',
			missing: missing.join(', '),
		});
	}

	const stats = await readStats();
	const queue = fastq.promise((index: number) => {
		const id = ids[index];
		return buildRecord(
			id,
			published[id],
			registry,
			stats[id]?.total.npmDownloadMonthly ?? 0,
			index,
			mode,
		);
	}, 16);
	const rows = await Promise.all(ids.map((_, index) => queue.push(index)));
	if (mode === 'stage') {
		await stageViews(
			input,
			published,
			Object.fromEntries(
				rows.map(({ record, font }) => [record.objectID, font]),
			),
			registry.axes,
		);
	}
	// The published views above also serve direct URLs. Only search is delisted.
	const retired = retiredIds(await readDeprecations());
	return rows
		.map((row) => row.record)
		.filter(({ objectID }) => !retired.has(objectID));
}
