import type { LoaderFunctionArgs } from 'react-router';

import {
	discoveryNotFound,
	loadDiscoveryRoute,
} from '@/utils/discovery.server';
import { loadSearch } from '@/utils/search.server';

export const loader = async (args: LoaderFunctionArgs) => {
	const pathname =
		args.params.group && args.params.tag
			? `/tags/${args.params.group}/${args.params.tag}`
			: args.params.language
				? `/languages/${args.params.language}`
				: args.params.category
					? `/categories/${args.params.category}`
					: '/variable-fonts';
	const route = await loadDiscoveryRoute(args);
	const { pages, taxonomy, revision } = route;
	const page = pages.find((item) => item.path === pathname);
	if (!page) {
		throw discoveryNotFound();
	}

	const { tags, classifications } = page.routeState;
	if (!('catalogFamilies' in route) || (!tags && !classifications)) {
		return loadSearch(args, { page, taxonomy, revision });
	}
	const matches = tags
		? route.familiesByTag[tags]
		: route.catalogFamilies.filter((family) =>
				family.classifications.some((id) => id === classifications),
			);
	const counts = new Map<string, number>();
	for (const family of matches) {
		for (const tag of family.tags) {
			counts.set(tag, (counts.get(tag) ?? 0) + 1);
		}
	}
	const related = pages
		.flatMap(({ path, label, routeState }) => {
			const count = routeState.tags && counts.get(routeState.tags);
			return path !== page.path && count ? [{ path, label, count }] : [];
		})
		.sort((a, b) => b.count - a.count)
		.slice(0, 3);
	return loadSearch(args, { page: { ...page, related }, taxonomy, revision });
};
