import { env } from 'cloudflare:workers';
import { ApiError, createClient } from '@fontsource-utils/api';
import { data } from 'react-router';

import { cacheHeaders } from '@/utils/cache';

const client = createClient({
	fetch: (input, init) =>
		import.meta.env.DEV || !env.API
			? fetch(input, init)
			: env.API.fetch(input, init),
});

client.interceptors.error.use((error) => {
	if (!(error instanceof ApiError)) {
		return error;
	}
	return data(
		{ error: error.message },
		{
			status: error.status,
			statusText: error.response.statusText,
			headers: cacheHeaders.noStore,
		},
	);
});

export const apiOptions = (signal?: AbortSignal) => ({ client, signal });
