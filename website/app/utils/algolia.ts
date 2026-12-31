import { z } from 'zod';

import { getFontAlternatives } from './font-alternatives.ts';
import {
	catalogQuery,
	type FontRecommendation,
	type RetiredSearchFamily,
} from './search.ts';

const ALGOLIA_CACHE_KEY_PREFIX = 'algolia:ssr:search-v5';

const SearchSnapshotSchema = z.object({
	revision: z.string().nullable(),
	languages: z.record(z.string(), z.number()).optional(),
});
export type SearchSnapshot = z.infer<typeof SearchSnapshotSchema>;

export async function getSearchSnapshot(env: Env): Promise<SearchSnapshot> {
	const value = await env.ALGOLIA?.get('catalog-revision');
	// Older catalogs stored only the workflow run ID.
	return value?.startsWith('{')
		? SearchSnapshotSchema.parse(JSON.parse(value))
		: { revision: value ?? null };
}

declare const __RETIRED_SEARCH__: Record<string, RetiredSearchFamily>;

export type SearchPromotion = [
	id: string,
	recommendation: FontRecommendation,
][];

const replacements = new Map(
	Object.entries(
		typeof __RETIRED_SEARCH__ === 'undefined' ? {} : __RETIRED_SEARCH__,
	),
);

// Retired families keep their own successors. Neither lookup matches partial names.
export function searchPromotion(query: string): SearchPromotion | undefined {
	const retired = replacements.get(query.trim().toLowerCase());
	if (retired) {
		return retired.replacements.map((id) => [
			id,
			{ kind: 'replacement', original: retired.family, originalId: retired.id },
		]);
	}
	return getFontAlternatives(query);
}

export const buildAlgoliaCacheKey = async (
	requestUrl: string,
	revision: string | null,
): Promise<string | undefined> => {
	const url = new URL(requestUrl);
	// qs preserves malformed escapes that URLSearchParams replaces or repairs.
	try {
		decodeURIComponent(url.search);
	} catch {
		return undefined;
	}
	const source = url.searchParams;
	// qs truncates after 1,000 entries, so ignored parameters can affect routing.
	if (url.search.split('&').length > 1000) {
		return undefined;
	}

	const searchParams = new Set([
		'query',
		'category',
		'variable',
		'sort',
		'subsets',
		'classifications',
		'tags',
		'languages',
	]);
	// qs treats [query] as query, but URLSearchParams keeps the brackets.
	if (
		[...source.keys()].some(
			(key) => key.startsWith('[') || key.split('[')[0] === 'collection',
		)
	) {
		return undefined;
	}

	const params = [...source]
		.filter(([key]) => searchParams.has(key.split('[')[0]))
		// Preserve order within a filter: qs can interpret mixed bracket/duplicate
		// entries differently when reordered. Independent filters can share a key.
		.sort(([left], [right]) => {
			const a = left.split('[')[0];
			const b = right.split('[')[0];
			return a < b ? -1 : a > b ? 1 : 0;
		});
	const digest = await crypto.subtle.digest(
		'SHA-256',
		new TextEncoder().encode(
			JSON.stringify([
				revision,
				searchPromotion(catalogQuery(source.get('query'))),
				url.pathname,
				new URLSearchParams(params).toString(),
			]),
		),
	);
	const hash = Array.from(new Uint8Array(digest), (byte) =>
		byte.toString(16).padStart(2, '0'),
	).join('');
	return `${ALGOLIA_CACHE_KEY_PREFIX}:${hash}`;
};
