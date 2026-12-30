import {
	getRegistryTaxonomy,
	type ListRegistryFamiliesResponse,
	listPublishedPackages,
	listRegistryFamilies,
} from '@fontsource-utils/api';

import { DEFAULT_SEARCH_INDEX, searchClient } from '@/utils/algolia-client';
import { apiOptions } from '@/utils/api.server';
import { getDiscoveryPages } from '@/utils/discovery';

export const loadDiscoveryData = async (signal?: AbortSignal) => {
	// Reuse search facets for shipped subset routes; registry describes source coverage.
	const [published, families, taxonomy, search] = await Promise.all([
		listPublishedPackages(undefined, apiOptions(signal)),
		listRegistryFamilies(undefined, apiOptions(signal)),
		getRegistryTaxonomy(undefined, apiOptions(signal)),
		searchClient.searchForHits({
			requests: [
				{
					indexName: DEFAULT_SEARCH_INDEX,
					hitsPerPage: 0,
					facets: ['subsets', 'category'],
					maxValuesPerFacet: 1000,
				},
			],
		}),
	]);
	const catalogFamilies: ListRegistryFamiliesResponse = [];
	const familiesByTag: Record<string, ListRegistryFamiliesResponse> = {};
	const classifications: Record<string, number> = {};
	let variable = 0;
	for (const family of families) {
		if (family.deprecation?.retired || !Object.hasOwn(published, family.id)) {
			continue;
		}
		catalogFamilies.push(family);
		if (published[family.id].variable) {
			variable++;
		}
		for (const id of family.classifications) {
			classifications[id] = (classifications[id] ?? 0) + 1;
		}
		for (const tag of family.tags) {
			familiesByTag[tag] ??= [];
			familiesByTag[tag].push(family);
		}
	}
	const facets = search.results[0].facets ?? {};
	const counts = {
		subsets: facets.subsets ?? {},
		categories: facets.category ?? {},
		classifications,
		variable,
		tags: Object.fromEntries(
			Object.entries(familiesByTag).map(([tag, members]) => [
				tag,
				members.length,
			]),
		),
	};
	return {
		published,
		pages: getDiscoveryPages(counts, taxonomy),
		catalogFamilies,
		familiesByTag,
		taxonomy,
	};
};
