import { env } from 'cloudflare:workers';
import { data } from 'react-router';

import { cacheHeaders } from '@/utils/cache';

const throwApiResponseError = async (
	response: Response,
	url: string,
): Promise<never> => {
	const body = await response.text();
	let message =
		body || response.statusText || `Failed to fetch data from ${url}`;

	if (body) {
		try {
			const payload = JSON.parse(body) as { error?: string };
			message = payload.error ?? body;
		} catch {
			// Preserve a non-JSON upstream error body as-is.
		}
	}

	throw data(
		{ error: message },
		{
			status: response.status,
			statusText: response.statusText,
			headers: cacheHeaders.noStore,
		},
	);
};

export const apiOptions = (signal?: AbortSignal) => ({
	signal,
	fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
		const request = new Request(input, init);
		const response = import.meta.env.DEV
			? await fetch(request)
			: await env.API.fetch(request);

		if (!response.ok) {
			await throwApiResponseError(response, request.url);
		}

		return response;
	},
});
