import {
	getTaxonomy,
	type ListFamiliesResponse,
	listFamilies,
	listPublishedPackages,
} from '@fontsource-utils/api';
import type { LoaderFunctionArgs } from 'react-router';

import { getSearchSnapshot, type SearchSnapshot } from '@/utils/algolia';
import { DEFAULT_SEARCH_INDEX, searchClient } from '@/utils/algolia-client';
import { apiOptions } from '@/utils/api.server';
import { cacheHeaders } from '@/utils/cache';
import { cloudflareContext } from '@/utils/cloudflare-context';
import {
	getDiscoveryPages,
	getLanguagePages,
	previewLanguageCounts,
} from '@/utils/discovery';
import {
	type DiscoveryCoverage,
	type DiscoveryNames,
	discoveryLanguages,
} from '@/utils/discovery-languages';

declare const __DISCOVERY_LANGUAGES__: DiscoveryCoverage;
const coverage = __DISCOVERY_LANGUAGES__;
declare const __DISCOVERY_NAMES__: DiscoveryNames;
export const languageNames = __DISCOVERY_NAMES__;

export const discoveryNotFound = () =>
	new Response('Not found', { status: 404, headers: cacheHeaders.noStore });

export const loadPublishedCatalog = async (signal?: AbortSignal) => {
	const [published, families] = await Promise.all([
		listPublishedPackages(undefined, apiOptions(signal)),
		listFamilies(apiOptions(signal)),
	]);
	const catalogFamilies = families.filter(
		(family) =>
			!family.deprecation?.retired && Object.hasOwn(published, family.id),
	);
	return { published, catalogFamilies };
};

export async function loadDiscoveryRoute(args: LoaderFunctionArgs) {
	const slug = args.params.language;
	if (!slug || !discoveryLanguages[slug]?.id) {
		return loadDiscoveryData(args);
	}
	const { env } = args.context.get(cloudflareContext);
	const snapshot = await getSearchSnapshot(env);
	// Indexed languages need neither package metadata nor legacy subset facets.
	if (snapshot.languages) {
		return {
			pages: getLanguagePages({ languages: snapshot.languages, subsets: {} }),
			revision: snapshot.revision,
			taxonomy: undefined,
		};
	}
	return loadDiscoveryData(args, snapshot);
}

export const loadDiscoveryData = async (
	{ request, context }: Pick<LoaderFunctionArgs, 'request' | 'context'>,
	snapshot?: SearchSnapshot,
) => {
	const { signal } = request;
	const { env } = context.get(cloudflareContext);
	// Reuse search facets for shipped subset routes; registry describes source coverage.
	const [
		{ published, catalogFamilies },
		taxonomy,
		{ languages, revision },
		search,
	] = await Promise.all([
		loadPublishedCatalog(signal),
		getTaxonomy(apiOptions(signal)),
		// The catalog exceeds the 1,000-value facet limit. Use all indexed counts.
		snapshot ?? getSearchSnapshot(env),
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
	const familiesByTag: Record<string, ListFamiliesResponse> = {};
	const classifications: Record<string, number> = {};
	let variable = 0;
	for (const family of catalogFamilies) {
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
		languages: languages ?? previewLanguageCounts(coverage, catalogFamilies),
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
		revision,
		published,
		pages: getDiscoveryPages(counts, taxonomy),
		languageCounts: counts.languages,
		catalogFamilies,
		familiesByTag,
		taxonomy,
	};
};
