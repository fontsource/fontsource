import { type MetaFunction, useLoaderData } from 'react-router';

import { breadcrumbs, ogMeta } from '@/utils/meta';
import { CatalogSearchPage, links } from './CatalogSearchPage';
import type { loader } from './loader.server';

export { links };

export const meta: MetaFunction<typeof loader> = ({ loaderData, location }) => {
	const page = loaderData?.discovery;
	if (!page) {
		return ogMeta({});
	}

	return [
		...ogMeta({
			title: `${page.heading} | Fontsource`,
			description: page.description,
		}),
		...(location.search
			? [{ name: 'robots', content: 'noindex, follow' }]
			: []),
		breadcrumbs(
			{ name: 'Browse', path: '/browse' },
			{ name: page.label, path: page.path },
		),
	];
};

export default function DiscoveryRoute() {
	// InstantSearch reads its routing configuration only when it mounts.
	const { discovery } = useLoaderData<typeof loader>();
	return <CatalogSearchPage key={discovery?.path} />;
}
