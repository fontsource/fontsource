import { http, server } from '@fontsource-utils/testing/http';
import { expect, it, vi } from 'vitest';

const retired = {
	id: 'sansita-one',
	family: 'Sansita One',
	replacements: ['sansita', 'sansita-swashed'],
};
vi.stubGlobal('__RETIRED_SEARCH__', {
	'sansita one': retired,
	'sansita 1': retired,
});
const replacement = (objectID: string) => ({
	objectID,
	recommendation: {
		kind: 'replacement',
		original: 'Sansita One',
		originalId: 'sansita-one',
	},
});
const { instantSearchClient, searchClient } = await import('./algolia-client');
vi.unstubAllGlobals();

const indexName = 'prod_POPULAR';
const hit = (objectID: string) => ({ objectID });

function serveResults(results: unknown[]) {
	let requests: unknown;
	server.use(
		http.post<never, { requests: unknown[] }>(
			'https://*.algolia.net/1/indexes/*/queries',
			async ({ request }) => {
				requests = (await request.json()).requests;
				return Response.json({ results });
			},
		),
	);
	return () => requests;
}

it('keeps filters, facet totals and all first-page matches for an exact retired name', async () => {
	const requests = serveResults([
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
	]);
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
	expect(requests()).toMatchObject([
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
	expect(response.results).toMatchObject([
		{
			hits: [replacement('sansita'), hit('other')],
			nbHits: 3,
			nbPages: 2,
			facets: { category: { serif: 3 } },
		},
		{ hits: [hit('one')], nbHits: 1 },
	]);
});

it.each([
	['Arial', 'arimo'],
	['Calibri', 'carlito'],
	['Georgia', 'gelasio'],
	['Times New Roman', 'tinos'],
	['Courier New', 'cousine'],
	['Century Gothic', 'compass'],
	['Verdana', 'glade'],
	['Impact', 'anvil'],
])('labels the %s alternative within the header limit', async (name, id) => {
	const query = ` ${name.toUpperCase()} `;
	const requests = serveResults([
		{ hits: ['a', 'b', 'c', 'd', 'e'].map(hit), nbHits: 5, hitsPerPage: 5 },
		{ hits: [hit(id)], nbHits: 1 },
	]);
	const { results } = await searchClient.searchForHits({
		requests: [{ indexName, query, hitsPerPage: 5 }],
	});
	expect(requests()).toMatchObject([
		{ query, filters: `NOT objectID:"${id}"` },
		{ query: '', filters: `(objectID:"${id}")`, analytics: false },
	]);
	expect(results[0].hits).toEqual([
		{ ...hit(id), recommendation: { original: name, kind: 'spacing' } },
		hit('a'),
		hit('b'),
		hit('c'),
		hit('d'),
	]);
});

it('orders alternatives and keeps the right explanation on each hit', async () => {
	serveResults([
		{ hits: [hit('other')], nbHits: 1, hitsPerPage: 1, nbPages: 1 },
		{ hits: [hit('comic-neue'), hit('comic-relief')], nbHits: 2 },
	]);
	const { results } = await instantSearchClient.search([
		{ indexName, params: { query: ' Comic  Sans-MS ', hitsPerPage: 1 } },
	]);
	expect(results[0]).toEqual({
		hits: [
			{
				...hit('comic-relief'),
				recommendation: { original: 'Comic Sans MS', kind: 'spacing' },
			},
			{
				...hit('comic-neue'),
				recommendation: {
					original: 'Comic Sans MS',
					kind: 'style',
					reason: expect.any(String),
				},
			},
			hit('other'),
		],
		nbHits: 3,
		nbPages: 1,
		hitsPerPage: 1,
	});
});

it('respects filters and never repeats alternatives on later pages', async () => {
	const requests = serveResults([
		{ hits: [hit('noto-serif-georgian')], nbHits: 1 },
		{ hits: [], nbHits: 0 },
		{ hits: [], nbHits: 0 },
		{ hits: [hit('other')], page: 1, nbHits: 2, nbPages: 2 },
		{ hits: [hit('aileron')], nbHits: 1 },
		{ hits: [hit('gelasio')], nbHits: 1 },
	]);
	const { results } = await instantSearchClient.search([
		{ indexName, params: { query: 'Georgian' } },
		{ indexName, params: { query: 'Times' } },
		{
			indexName,
			params: { query: 'Helvetica Neue', facetFilters: ['variable:false'] },
		},
		{ indexName, params: { query: 'Georgia', page: 1, hitsPerPage: 1 } },
	]);
	expect(requests()).toMatchObject([
		{ query: 'Georgian' },
		{ query: 'Times' },
		{ query: 'Helvetica Neue', facetFilters: ['variable:false'] },
		{ query: 'Georgia', page: 1 },
		{ query: '', facetFilters: ['variable:false'] },
		{ query: '', page: 0 },
	]);
	expect(results).toMatchObject([
		{ hits: [hit('noto-serif-georgian')] },
		{ hits: [] },
		{
			hits: [
				{
					objectID: 'aileron',
					recommendation: {
						original: 'Helvetica Neue',
						kind: 'style',
						reason: expect.stringContaining('spacing'),
					},
				},
			],
			nbHits: 1,
		},
		{ hits: [hit('other')], page: 1, nbHits: 3, nbPages: 2 },
	]);
});

it('finds successors by display name even if the header search has no other hits', async () => {
	serveResults([
		{ hits: [], nbHits: 0, nbPages: 0 },
		{ hits: [hit('sansita-swashed'), hit('sansita')], nbHits: 2 },
	]);
	const response = await searchClient.searchForHits({
		requests: [{ indexName, query: ' Sansita 1 ', hitsPerPage: 5 }],
	});
	expect(response.results).toEqual([
		{
			hits: [replacement('sansita'), replacement('sansita-swashed')],
			nbHits: 2,
			nbPages: 1,
		},
	]);
});
