import type { UiState } from 'instantsearch.js';
import { history } from 'instantsearch.js/es/lib/routers';
import type { BrowserHistoryArgs } from 'instantsearch.js/es/lib/routers/history';
import type { RouterProps } from 'instantsearch.js/es/middlewares';
import type { InstantSearchServerState } from 'react-instantsearch';

import type { SearchFacets } from '@/features/discovery/Dropdowns';
import {
	createSearchState,
	type SearchState,
} from '@/features/discovery/observables';
import { DEFAULT_SEARCH_INDEX } from '@/utils/algolia-client';
import type { DiscoveryPage } from '@/utils/discovery';
import { getPreviewText } from '@/utils/language/language';
import { MAX_SEARCH_QUERY_LENGTH } from '@/utils/search';

export interface SearchProps extends SearchFacets {
	discovery?: DiscoveryPage;
	hasCollectionFilter: boolean;
	serverState?: InstantSearchServerState;
	serverUrl: string;
}

interface SearchRouteState {
	category?: string;
	collection?: string;
	query?: string;
	sort?: string;
	subsets?: string | string[];
	classifications?: string | string[];
	tags?: string | string[];
	languages?: string | string[];
	variable?: boolean;
}

// Keep languageIds as a refinement facet. Cards need only the preview chosen at index time.
const catalogSearchParameters = {
	hitsPerPage: 48,
	attributesToRetrieve: [
		'family',
		'defSubset',
		'category',
		'variable',
		'preview',
	],
	attributesToHighlight: [],
};

const sortMap: Record<string, string> = {
	[DEFAULT_SEARCH_INDEX]: 'popular',
	prod_NEWEST: 'newest',
	prod_NAME: 'name',
	prod_RANDOM: 'random',

	popular: DEFAULT_SEARCH_INDEX,
	newest: 'prod_NEWEST',
	name: 'prod_NAME',
	random: 'prod_RANDOM',
};

const refinementFacets = [
	['subsets', 'subsets'],
	['classifications', 'classifications'],
	['tags', 'tags'],
	['languageIds', 'languages'],
] as const;

const parseRefinements = (value: unknown): string[] =>
	(Array.isArray(value) ? value : [value])
		.filter((item): item is string => typeof item === 'string')
		.flatMap((item) => item.split(',').filter(Boolean));

const createPageSearchState = (
	discovery?: DiscoveryPage,
): ReturnType<typeof createSearchState> => {
	const state = createSearchState();
	const subset = discovery?.routeState.subsets;
	if (subset) {
		state.language = subset;
		state.preview.presetValue = getPreviewText(subset);
	}

	return state;
};

const routing = (
	serverUrl: string,
	state$: SearchState,
	discovery?: DiscoveryPage,
	navigate?: (url: string) => void,
): RouterProps<UiState, SearchRouteState> => {
	const indexName = DEFAULT_SEARCH_INDEX;
	return {
		router: history({
			getLocation: () => {
				return typeof window === 'undefined'
					? (new URL(serverUrl) as unknown as Location)
					: window.location;
			},
			createURL: ({ qsModule, routeState }) => {
				const query = qsModule.stringify(routeState);
				if (discovery && query === qsModule.stringify(discovery.routeState)) {
					return discovery.path;
				}

				return query ? `/?${query}` : '/';
			},
			parseURL: ({ qsModule, location }) => {
				const routeState = qsModule.parse(location.search.slice(1), {
					arrayLimit: 99,
				}) as SearchRouteState;

				return discovery
					? { ...discovery.routeState, ...routeState }
					: routeState;
			},
			...(navigate ? { push: (url: string) => void navigate(url) } : {}),
			cleanUrlOnDispose: false,
		} satisfies Partial<BrowserHistoryArgs<SearchRouteState>>),
		stateMapping: {
			stateToRoute(uiState) {
				const index = uiState[indexName];
				const collectionId = state$.collectionId.peek();
				const route: SearchRouteState = {};
				if (index.query) {
					route.query = index.query;
				}
				if (collectionId) {
					route.collection = collectionId;
				}
				for (const [facet, param] of refinementFacets) {
					const values = index.refinementList?.[facet];
					if (values?.length) {
						route[param] = values.join(',');
					}
				}
				if (index.menu?.category) {
					route.category = index.menu.category;
				}
				if (index.toggle?.variable === true) {
					route.variable = true;
				}
				if (index.sortBy) {
					route.sort = sortMap[index.sortBy];
				}
				return route;
			},
			routeToState(route) {
				state$.collectionId.set(route.collection ?? null);
				const refinementList: Record<string, string[]> = {};
				for (const [facet, param] of refinementFacets) {
					const values = parseRefinements(route[param]);
					if (values.length) {
						refinementList[facet] = values;
					}
				}
				return {
					[indexName]: {
						query:
							typeof route.query === 'string'
								? route.query.slice(0, MAX_SEARCH_QUERY_LENGTH)
								: '',
						refinementList,
						...(route.category ? { menu: { category: route.category } } : {}),
						...(route.variable ? { toggle: { variable: true } } : {}),
						...(route.sort ? { sortBy: sortMap[route.sort] } : {}),
					},
				};
			},
		},
	};
};

export { catalogSearchParameters, createPageSearchState, routing };
