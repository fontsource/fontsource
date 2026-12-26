import type { LoaderFunctionArgs } from 'react-router';

import { cacheHeaders } from '@/utils/cache';
import { searchDocs } from '@/utils/docs/search.server';

export const loader = async ({ request }: LoaderFunctionArgs) => {
	const { searchParams } = new URL(request.url);
	const query = searchParams.get('query')?.trim() ?? '';
	return Response.json(await searchDocs(query), {
		headers: cacheHeaders.short,
	});
};
