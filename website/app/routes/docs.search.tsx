import type { LoaderFunctionArgs } from 'react-router';

import { cacheHeaders } from '@/utils/cache';
import { endpoints, searchDocs } from '@/utils/docs/source.server';

export const loader = async ({ request }: LoaderFunctionArgs) => {
	const { searchParams } = new URL(request.url);
	const query = searchParams.get('query')?.trim() ?? '';
	if (query.length < 2) {
		return Response.json([], { headers: cacheHeaders.short });
	}

	const results = await searchDocs(query);

	return Response.json(
		// Search schemas and guide cards, but don't display raw JSON or MDX.
		results
			.filter(({ type, url }) => {
				if (type === 'page') {
					return true;
				}
				if (url.startsWith('/docs/api/')) {
					return false;
				}
				return type !== 'text' || url.split('#')[0] !== '/docs/guides';
			})
			.slice(0, 8)
			.map((result) => ({
				...result,
				method: endpoints[result.url]?.method,
			})),
		{ headers: cacheHeaders.short },
	);
};
