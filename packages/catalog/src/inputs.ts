import { join } from 'node:path';

import { listStats } from '@fontsource-utils/api';
import {
	familySchema,
	familyTagsSchema,
	type LanguageCatalog,
	languageCatalogSchema,
	taxonomySchema,
} from '@fontsource-utils/formats/family';
import { RegistryAxesSchema } from '@fontsource-utils/formats/views';
import { forEachConcurrent } from '@fontsource-utils/registry/concurrency';
import {
	listFamilyKeys,
	readJson,
	registryData,
} from '@fontsource-utils/registry/data';
import { z } from 'zod';

// Search only needs discovery metadata, not inspections of every font file.
const discoveryFamilySchema = z.object(familySchema.shape).pick({
	status: true,
	family: true,
	displayName: true,
	designer: true,
	classifications: true,
	tags: true,
	languages: true,
	primaryLanguage: true,
	primaryScript: true,
	previewSubset: true,
	sampleText: true,
	previewContext: true,
});

export type Family = z.infer<typeof discoveryFamilySchema> & {
	searchTags?: string[];
};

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

	const keys = await listFamilyKeys(registryData);
	await forEachConcurrent(
		keys,
		async (key) => {
			const family = discoveryFamilySchema.parse(
				await readJson(join(registryData, 'families', key, 'family.json')),
			);
			families.set(key.split('/')[1], family);
		},
		16,
	);
	if (!families.size) {
		throw new Error('Registry contains no families');
	}

	const tags = familyTagsSchema.parse(
		await readJson(join(registryData, 'family-tags.json')),
	);
	for (const [tag, ids] of Object.entries(tags)) {
		for (const id of ids) {
			const family = families.get(id);
			if (family) {
				family.searchTags ??= [];
				family.searchTags.push(tag);
			}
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
