import ky, { isNetworkError } from 'ky';

import { revisionSchema } from './families/schema.ts';

export function registryRevision(response: Response, expected?: string) {
	const revision = revisionSchema.safeParse(
		response.headers.get('X-Registry-Revision'),
	);
	if (!revision.success || (expected && revision.data !== expected)) {
		throw new Error('Missing or mismatched registry revision');
	}
	return revision.data;
}

const registry = ky.create({
	timeout: false,
	throwHttpErrors: false,
	retry: {
		limit: 4,
		delay: (attempt) => 1000 * 2 ** (attempt - 1),
		jitter: (delay) => delay * (0.5 + Math.random() / 2),
	},
	hooks: {
		// Retry from headers alone, without waiting for an error body.
		afterResponse: [
			({ response, retryCount, options }) => {
				if (
					retryCount >= options.retry.limit ||
					![429, 500, 502, 503, 504].includes(response.status)
				) {
					return;
				}
				const header = response.headers.get('Retry-After');
				if (!header) {
					return ky.retry();
				}
				const delay = /^\d+$/.test(header)
					? Number(header) * 1000
					: Date.parse(header) - Date.now();
				if (Number.isNaN(delay)) {
					return ky.retry();
				}
				// Never retry earlier than requested or sleep indefinitely.
				if (delay <= 60_000) {
					return ky.retry({ delay: Math.max(0, delay) });
				}
			},
		],
	},
});

export async function fetchRegistryInput(
	url: URL | Request,
	options: Pick<RequestInit, 'signal' | 'redirect'> = {},
) {
	try {
		return await registry.get(url, options);
	} catch (error) {
		if (isNetworkError(error)) {
			throw error.cause;
		}
		throw error;
	}
}
