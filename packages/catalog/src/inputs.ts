import { join } from 'node:path';

import { listStats } from '@fontsource-utils/api';
import {
	familyTagsSchema,
	type LanguageCatalog,
	languageCatalogSchema,
	type Family as RegistryFamily,
	taxonomySchema,
} from '@fontsource-utils/formats/family';
import { RegistryAxesSchema } from '@fontsource-utils/formats/views';
import {
	listFamilyKeys,
	readJson,
	registryData,
} from '@fontsource-utils/registry/data';
import fastq from 'fastq';
import { z } from 'zod';

export type Family = Pick<
	RegistryFamily,
	| 'family'
	| 'displayName'
	| 'designer'
	| 'classifications'
	| 'tags'
	| 'languages'
	| 'primaryLanguage'
	| 'primaryScript'
	| 'previewSubset'
	| 'sampleText'
	| 'previewContext'
>;

export interface Registry {
	families: Map<string, Family>;
	languages: LanguageCatalog;
	taxonomy: {
		classifications: Record<string, { label: string }>;
		tags: Record<string, { label: string }>;
	};
	axes: z.infer<typeof RegistryAxesSchema>;
}

export async function readRegistry(): Promise<Registry> {
	const families = new Map<string, Family>();

	const reads = fastq.promise(async (key: string) => {
		const family = (await readJson(
			join(registryData, 'families', key, 'family.json'),
		)) as Family;
		families.set(key.split('/')[1], family);
	}, 16);
	const keys = await listFamilyKeys(registryData);
	await Promise.all(keys.map((key) => reads.push(key)));
	if (!families.size) {
		throw new Error('Registry contains no families');
	}

	const tags = familyTagsSchema.parse(
		await readJson(join(registryData, 'family-tags.json')),
	);
	for (const [tag, ids] of Object.entries(tags)) {
		for (const id of ids) {
			families.get(id)?.tags.push(tag);
		}
	}

	return {
		families,
		axes: RegistryAxesSchema.parse(
			await readJson(join(registryData, 'axes.json')),
		),
		languages: languageCatalogSchema.parse(
			await readJson(join(registryData, 'languages.json')),
		),
		taxonomy: taxonomySchema.parse(
			await readJson(join(registryData, 'taxonomy.json')),
		),
	};
}

export async function readStats() {
	const data = await listStats({
		parseAs: 'json',
		signal: AbortSignal.timeout(30_000),
	});

	const stats = z
		.record(
			z.string(),
			z.object({
				total: z.object({ npmDownloadMonthly: z.number().int().nonnegative() }),
			}),
		)
		.parse(data);
	if (!Object.keys(stats).length) {
		throw new Error('Empty download statistics');
	}

	return stats;
}
