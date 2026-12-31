import { createFetchRequester } from '@algolia/requester-fetch';
import {
	liteClient as algoliasearch,
	type LiteClient,
	type SearchForHits,
	type SearchResponse,
	type SearchResult,
} from 'algoliasearch/lite';

import { type SearchPromotion, searchPromotion } from './algolia.ts';

export const ALGOLIA_APP_ID = 'WNATE69PVR';
export const DEFAULT_SEARCH_INDEX = 'prod_POPULAR';

function hasHits<T>(result: SearchResult<T>): result is SearchResponse<T> {
	return 'hits' in result && Array.isArray(result.hits);
}

function promote<T>(
	result: SearchResponse<T>,
	matches: SearchResponse<T>,
	promotion: SearchPromotion,
	limit?: number,
) {
	const recommended = promotion.flatMap(([id, recommendation]) => {
		const hit = matches.hits.find((match) => match.objectID === id);
		return hit ? [{ ...hit, recommendation }] : [];
	});
	if (!result.page && result.hitsPerPage !== 0) {
		// Infinite scroll must keep every organic hit on its original page.
		result.hits = [...recommended, ...result.hits].slice(0, limit);
	}
	result.nbHits = (result.nbHits ?? 0) + (matches.nbHits ?? 0);
	if (result.nbHits && !result.nbPages) {
		result.nbPages = 1;
	}
	for (const [facet, values] of Object.entries(matches.facets ?? {})) {
		result.facets ??= {};
		const facets: Record<string, Record<string, number>> = result.facets;
		facets[facet] ??= {};
		const counts = facets[facet];
		for (const [value, n] of Object.entries(values)) {
			counts[value] = (counts[value] ?? 0) + n;
		}
	}
}

const createSearchClient = (infiniteScroll = false): LiteClient => {
	const client = algoliasearch(
		ALGOLIA_APP_ID,
		'8b36fe56fca654afaeab5e6f822c14bd',
		{
			requester: createFetchRequester(),
		},
	);

	// Both InstantSearch (nested params) and the header (flat params) call search.
	// Keep both sets disjoint so filters, facet counts and totals agree.
	const search = client.search.bind(client);
	client.search = async <T>(
		input: Parameters<LiteClient['search']>[0],
		options?: Parameters<LiteClient['search']>[1],
	) => {
		const requests = Array.isArray(input)
			? input.map(({ params, ...request }) => ({ ...request, ...params }))
			: input.requests;
		const extra: SearchForHits[] = [];
		const positions = new Map<number, SearchPromotion>();
		const queries = requests.map((request, index) => {
			if (request.type === 'facet' || !('query' in request) || !request.query) {
				return request;
			}
			const promotion = searchPromotion(request.query);
			if (!promotion) {
				return request;
			}
			const keys = promotion.map(([id]) => `objectID:${JSON.stringify(id)}`);
			const prefix = request.filters ? `(${request.filters}) AND ` : '';
			positions.set(index, promotion);
			extra.push({
				...request,
				query: '',
				analytics: false,
				page: 0,
				hitsPerPage: promotion.length,
				filters: `${prefix}(${keys.join(' OR ')})`,
			});
			return {
				...request,
				filters: prefix + keys.map((key) => `NOT ${key}`).join(' AND '),
			};
		});
		if (!extra.length) {
			return search<T>(input, options);
		}
		const { results } = await search<T>(
			{ requests: [...queries, ...extra] },
			options,
		);
		const combined = results.slice(0, requests.length);
		let cursor = requests.length;
		for (const [index, promotion] of positions) {
			const result = results[index];
			const matches = results[cursor++];
			if (matches && hasHits(result) && hasHits(matches)) {
				const copy = structuredClone(result);
				promote(
					copy,
					matches,
					promotion,
					infiniteScroll ? undefined : copy.hitsPerPage,
				);
				combined[index] = copy;
			}
		}
		return { results: combined };
	};
	return client;
};

export const searchClient: LiteClient = createSearchClient();

// InstantSearch hydration modifies its client; keep direct API calls isolated.
export const instantSearchClient: LiteClient = createSearchClient(true);
