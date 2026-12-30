import type { DeprecationRegistry } from '@fontsource-utils/formats/family';
import { retiredIds } from '@fontsource-utils/registry/data';
import { previewLanguage } from '@fontsource-utils/registry/preview';
import type { Rule } from 'algoliasearch';

import type { publishedFields } from './family.ts';
import type { Family, Registry } from './inputs.ts';

export const retirementRulePrefix = 'fontsource-retired-';

// Match the full old name, not individual words like “One” or “Condensed”.
export function discoveryRecords(
	records: ReturnType<typeof searchRecord>[],
	deprecations: DeprecationRegistry,
	families: Registry['families'],
) {
	const retired = retiredIds(deprecations);
	const active = records.filter(({ objectID }) => !retired.has(objectID));
	const available = new Set(active.map(({ objectID }) => objectID));
	const rules: Rule[] = [];
	for (const objectID of retired) {
		const source = families.get(objectID);
		const promote = deprecations[objectID].replacements
			?.filter((id) => available.has(id))
			.map((id, position) => ({ objectID: id, position }));
		if (source && promote?.length) {
			const { family, displayName = family } = source;
			rules.push({
				objectID: retirementRulePrefix + objectID,
				conditions: [...new Set([family, displayName])].map((pattern) => ({
					pattern,
					anchoring: 'is',
					alternatives: false,
				})),
				consequence: { promote, filterPromotes: true },
			});
		}
	}
	return { records: active, rules };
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
