import {
	type GetRegistryTaxonomyResponse,
	getRegistryTaxonomy,
	listRegistryLanguages,
} from '@fontsource-utils/api';
import { observable } from '@legendapp/state';
import { MantineProvider } from '@mantine/core';
import { renderToString } from 'react-dom/server';
import {
	Configure,
	getServerState,
	InstantSearch,
	type InstantSearchServerState,
	InstantSearchSSRProvider,
} from 'react-instantsearch';
import { data, type LoaderFunctionArgs, StaticRouter } from 'react-router';

import { CollectionsProvider } from '@/features/collections/CollectionsProvider';
import type { SearchFacets } from '@/features/discovery/Dropdowns';
import { Filters } from '@/features/discovery/Filters';
import { InfiniteHits } from '@/features/discovery/Hits';
import { theme } from '@/styles/theme';
import { buildAlgoliaCacheKey } from '@/utils/algolia';
import {
	DEFAULT_SEARCH_INDEX,
	instantSearchClient,
} from '@/utils/algolia-client';
import { apiOptions } from '@/utils/api.server';
import { cacheHeaders, PUBLIC_ORIGIN } from '@/utils/cache';
import { cloudflareContext } from '@/utils/cloudflare-context';
import type { DiscoveryPage } from '@/utils/discovery';
import { catalogLanguage } from '@/utils/language/payload.server';
import {
	catalogSearchParameters,
	createPageSearchState,
	routing,
	type SearchProps,
} from '@/utils/search-config';

const ALGOLIA_TTL_SECONDS = 6 * 60 * 60; // 6 hours

const getSearchServerState = (
	serverUrl: string,
	facets: SearchFacets,
	discovery: DiscoveryPage | undefined,
) => {
	const state$ = observable(createPageSearchState(discovery));
	const requestUrl = new URL(serverUrl);

	return getServerState(
		<StaticRouter location={`${requestUrl.pathname}${requestUrl.search}`}>
			<MantineProvider theme={theme}>
				<InstantSearchSSRProvider>
					<InstantSearch
						searchClient={instantSearchClient}
						indexName={DEFAULT_SEARCH_INDEX}
						routing={routing(serverUrl, state$, discovery)}
					>
						<CollectionsProvider>
							<Configure {...catalogSearchParameters} />
							<Filters state$={state$} {...facets} />
							<InfiniteHits state$={state$} languages={facets.languages} />
						</CollectionsProvider>
					</InstantSearch>
				</InstantSearchSSRProvider>
			</MantineProvider>
		</StaticRouter>,
		{ renderToString },
	);
};

export const loadSearch = async (
	{ request, context }: LoaderFunctionArgs,
	discovery?: DiscoveryPage,
	discoveryTaxonomy?: GetRegistryTaxonomyResponse,
) => {
	const options = apiOptions(request.signal);
	const { env, ctx } = context.get(cloudflareContext);
	const requestUrl = new URL(request.url);
	const hasCollectionFilter = requestUrl.searchParams.has('collection');
	const [languages, taxonomy, revision] = await Promise.all([
		listRegistryLanguages(undefined, options),
		discoveryTaxonomy ?? getRegistryTaxonomy(undefined, options),
		hasCollectionFilter || !env.ALGOLIA
			? null
			: env.ALGOLIA.get('catalog-revision'),
	]);
	const facets = { languages: languages.map(catalogLanguage), taxonomy };
	const serverUrl = `${PUBLIC_ORIGIN}${requestUrl.pathname}${requestUrl.search}`;
	let serverState: InstantSearchServerState | undefined;
	// Collection membership exists only in localStorage and is unavailable to SSR.
	if (!hasCollectionFilter && !env.ALGOLIA) {
		serverState = await getSearchServerState(serverUrl, facets, discovery);
	} else if (!hasCollectionFilter && env.ALGOLIA) {
		const cacheKey = await buildAlgoliaCacheKey(serverUrl, revision);
		const cachedState = cacheKey
			? await env.ALGOLIA.get<InstantSearchServerState>(cacheKey, 'json')
			: null;
		serverState =
			cachedState ?? (await getSearchServerState(serverUrl, facets, discovery));

		if (cacheKey && !cachedState) {
			ctx.waitUntil(
				env.ALGOLIA.put(cacheKey, JSON.stringify(serverState), {
					expirationTtl: ALGOLIA_TTL_SECONDS,
				}),
			);
		}
	}

	return data<SearchProps>(
		{
			discovery,
			hasCollectionFilter,
			serverState,
			serverUrl,
			...facets,
		},
		{
			headers: cacheHeaders.short,
		},
	);
};

export const loader = (args: LoaderFunctionArgs) => loadSearch(args);
