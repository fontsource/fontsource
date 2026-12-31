import type {
	HeadersFunction,
	MetaFunction,
	ShouldRevalidateFunctionArgs,
} from 'react-router';

import { HOME_DISCOVERY_LINKS } from '@/utils/agent-discovery';
import { ogMeta } from '@/utils/meta';

export {
	CatalogSearchPage as default,
	links,
} from '@/features/discovery/CatalogSearchPage';
export { loader } from '@/utils/search.server';
export const shouldRevalidate = ({
	currentUrl,
	nextUrl,
	formMethod,
	defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) => {
	// InstantSearch owns client-side refinements; keep its loaded pages in place.
	const isSearchOnlyNavigation =
		!formMethod &&
		currentUrl.pathname === nextUrl.pathname &&
		currentUrl.search !== nextUrl.search;

	return isSearchOnlyNavigation ? false : defaultShouldRevalidate;
};

export const meta: MetaFunction = ({ location }) => [
	...ogMeta({ title: 'Free Open-Source Fonts for Desktop & Web | Fontsource' }),
	...(location.search ? [{ name: 'robots', content: 'noindex, follow' }] : []),
];

export const headers: HeadersFunction = ({ parentHeaders }) => {
	for (const link of HOME_DISCOVERY_LINKS) {
		parentHeaders.append('Link', link);
	}

	return parentHeaders;
};
