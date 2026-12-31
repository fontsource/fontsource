import type { DeprecationRegistry } from '@fontsource-utils/formats/family';
import { retiredIds } from '@fontsource-utils/registry/data';
import { previewLanguage } from '@fontsource-utils/registry/preview';

import type { publishedFields } from './family.ts';
import type { Family, Registry } from './inputs.ts';

export function discoveryRecords(
	records: ReturnType<typeof searchRecord>[],
	deprecations: DeprecationRegistry,
) {
	const retired = retiredIds(deprecations);
	return records.filter(({ objectID }) => !retired.has(objectID));
}

export function languageCounts(records: ReturnType<typeof discoveryRecords>) {
	const counts: Record<string, number> = {};
	for (const { languageIds } of records) {
		for (const id of new Set(languageIds)) {
			counts[id] = (counts[id] ?? 0) + 1;
		}
	}
	return counts;
}

function catalogPreview(family: Family, languages: Registry['languages']) {
	const { sampleText, previewSubset, previewContext } = family;

	const primaryLanguage = previewLanguage(family, languages);
	if (!sampleText && !previewSubset && !previewContext && !primaryLanguage) {
		return;
	}
	return {
		sampleText: sampleText && { short: sampleText.short },
		previewSubset,
		previewContext,
		primaryLanguage,
	};
}

export function searchRecord(
	id: string,
	fields: ReturnType<typeof publishedFields>,
	registry: Registry,
	downloadMonth: number,
	randomIndex: number,
) {
	const family = registry.families.get(id);
	const { lastModified, variable, ...metadata } = fields;
	const classifications = family?.classifications ?? [];
	const classification = classifications.find((value) => value !== 'symbols');
	const preview = family && catalogPreview(family, registry.languages);
	const tags = [...new Set(family?.tags)].sort();

	return {
		objectID: id,
		...(preview && { preview }),
		...metadata,
		family: family?.family ?? metadata.family,
		category:
			classification === 'slab-serif'
				? 'serif'
				: (classification ?? metadata.category),
		variable,
		lastModified: Math.floor(new Date(lastModified).getTime() / 1000),
		downloadMonth,
		randomIndex,
		classifications,
		tags,
		languageIds: family?.languages ?? [],
		displayName: family?.displayName ?? family?.family ?? metadata.family,
		designer: family?.designer ?? '',
		classificationLabels: classifications.map(
			(id) => registry.taxonomy.classifications[id].label,
		),
		tagLabels: tags.map((id) => registry.taxonomy.tags[id].label),
	};
}
