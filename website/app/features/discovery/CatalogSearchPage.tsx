import { useObservable, useValue } from '@legendapp/state/react';
import { Box } from '@mantine/core';
import { useEffect, useRef } from 'react';
import {
	Configure,
	InstantSearch,
	InstantSearchSSRProvider,
} from 'react-instantsearch';
import {
	type LinksFunction,
	useLoaderData,
	useLocation,
	useNavigate,
	useNavigation,
} from 'react-router';

import { CarbonAd } from '@/components/CarbonAd';
import { useCollectionsStore } from '@/features/collections/CollectionsProvider';
import browse from '@/styles/browse.module.css';
import classes from '@/styles/global.module.css';
import {
	ALGOLIA_APP_ID,
	DEFAULT_SEARCH_INDEX,
	instantSearchClient,
} from '@/utils/algolia-client';
import {
	catalogSearchParameters,
	createPageSearchState,
	routing,
	type SearchProps,
} from '@/utils/search-config';
import { CatalogHeading } from './CatalogHeading';
import { Filters } from './Filters';
import { InfiniteHits } from './Hits';
import { ScrollToTop } from './ScrollToTop';

let previousSearch:
	| {
			key: string;
			state: ReturnType<typeof createPageSearchState>;
	  }
	| undefined;

export const links: LinksFunction = () => [
	// Preview stylesheets redirect to the registry before the browser discovers their fonts.
	{ rel: 'preconnect', href: 'https://api.fontsource.org' },
	{
		rel: 'preconnect',
		href: `https://${ALGOLIA_APP_ID}-dsn.algolia.net`,
		crossOrigin: 'anonymous',
	},
];

export function CatalogSearchPage() {
	const {
		discovery,
		hasCollectionFilter,
		serverState,
		serverUrl,
		languages,
		taxonomy,
	} = useLoaderData<SearchProps>();
	const showSponsor =
		discovery?.kind === 'language' || discovery?.kind === 'variable';
	const collectionsStore = useCollectionsStore();
	const collectionsReady = useValue(collectionsStore.ready$);
	const navigate = useNavigate();
	const location = useLocation();
	const navigation = useNavigation();
	const navigationState = useRef(navigation.state);
	const searchRef = useRef<HTMLDivElement>(null);
	navigationState.current = navigation.state;
	// Ignore delayed search URL writes once React Router is leaving this page.
	const navigateSearch = (url: string) => {
		if (
			navigationState.current === 'idle' &&
			url !== `${window.location.pathname}${window.location.search}`
		) {
			void navigate(url, { preventScrollReset: true });
		}
	};

	const state$ = useObservable(() =>
		previousSearch &&
		(previousSearch.key === location.key ||
			previousSearch.key === location.state?.searchKey)
			? previousSearch.state
			: createPageSearchState(discovery),
	);
	useEffect(
		() => () => {
			previousSearch = { key: location.key, state: state$.peek() };
		},
		[location.key, state$],
	);
	// Avoid clearing a persisted collection before Legend restores it.
	if (hasCollectionFilter && !collectionsReady) {
		return null;
	}

	return (
		<InstantSearchSSRProvider {...serverState}>
			<InstantSearch
				searchClient={instantSearchClient}
				indexName={DEFAULT_SEARCH_INDEX}
				routing={routing(serverUrl, state$, discovery, navigateSearch)}
			>
				<Configure {...catalogSearchParameters} />
				{discovery && (
					<CatalogHeading
						page={discovery}
						sponsor={
							showSponsor && (
								<CarbonAd
									layout="horizontal"
									slotClassName={browse.headingSponsor}
								/>
							)
						}
					/>
				)}
				<Box className={classes.background}>
					<Box
						className={classes.container}
						pt={discovery ? 24 : undefined}
						ref={searchRef}
					>
						<Filters
							state$={state$}
							languages={languages}
							taxonomy={taxonomy}
						/>
					</Box>
				</Box>
				<Box className={classes.container}>
					<InfiniteHits state$={state$} languages={languages} />
					<ScrollToTop containerId="#hits" targetRef={searchRef} />
				</Box>
			</InstantSearch>
		</InstantSearchSSRProvider>
	);
}
