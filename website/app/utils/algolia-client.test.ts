import { http, server } from '@fontsource-utils/testing/http';
import { expect, it, vi } from 'vitest';

vi.stubGlobal('__RETIRED_SEARCH__', {
	'sansita one': ['sansita', 'sansita-swashed'],
	'sansita 1': ['sansita', 'sansita-swashed'],
});
const { instantSearchClient, searchClient } = await import('./algolia-client');
vi.unstubAllGlobals();

const indexName = 'prod_POPULAR';
const hit = (objectID: string) => ({ objectID });

it('keeps filters, facet totals and all first-page matches for an exact retired name', async () => {
	server.use(
		http.post(
			'https://*.algolia.net/1/indexes/*/queries',
			async ({ request }) => {
				const { requests } = (await request.json()) as { requests: unknown[] };
				expect(requests).toMatchObject([
					{
						query: 'Sansita One',
						filters:
							'(objectID:"sansita" OR objectID:"other") AND NOT objectID:"sansita" AND NOT objectID:"sansita-swashed"',
					},
					{ query: 'One' },
					{
						query: '',
						filters:
							'(objectID:"sansita" OR objectID:"other") AND (objectID:"sansita" OR objectID:"sansita-swashed")',
						facetFilters: ['category:serif'],
						analytics: false,
					},
				]);
				return Response.json({
					results: [
						{
							hits: [hit('other')],
							nbHits: 2,
							nbPages: 2,
							hitsPerPage: 1,
							facets: { category: { serif: 2 } },
						},
						{ hits: [hit('one')], nbHits: 1 },
						{
							hits: [hit('sansita')],
							nbHits: 1,
							facets: { category: { serif: 1 } },
						},
					],
				});
			},
		),
	);
	const response = await instantSearchClient.search([
		{
			indexName,
			params: {
				query: 'Sansita One',
				hitsPerPage: 1,
				filters: 'objectID:"sansita" OR objectID:"other"',
				facetFilters: ['category:serif'],
			},
		},
		{ indexName, params: { query: 'One' } },
	]);
	expect(response.results).toMatchObject([
		{
			hits: [hit('sansita'), hit('other')],
			nbHits: 3,
			nbPages: 2,
			facets: { category: { serif: 3 } },
		},
		{ hits: [hit('one')], nbHits: 1 },
	]);
});

it('finds successors by display name even if the header search has no other hits', async () => {
	server.use(
		http.post('https://*.algolia.net/1/indexes/*/queries', () =>
			Response.json({
				results: [
					{ hits: [], nbHits: 0, nbPages: 0 },
					{ hits: [hit('sansita-swashed'), hit('sansita')], nbHits: 2 },
				],
			}),
		),
	);
	const response = await searchClient.searchForHits({
		requests: [{ indexName, query: ' Sansita 1 ', hitsPerPage: 5 }],
	});
	expect(response.results).toEqual([
		{ hits: [hit('sansita'), hit('sansita-swashed')], nbHits: 2, nbPages: 1 },
	]);
});
