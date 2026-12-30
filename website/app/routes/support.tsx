import type { LoaderFunctionArgs } from 'react-router';
import { redirect } from 'react-router';

import { cacheHeaders } from '@/utils/cache';

export const loader = ({ request }: LoaderFunctionArgs) =>
	redirect(`/sponsor${new URL(request.url).search}`, {
		status: 301,
		headers: cacheHeaders.stable,
	});
