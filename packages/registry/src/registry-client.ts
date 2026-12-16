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
		limit: 2,
		delay: (attempt) => 500 * 2 ** (attempt - 1),
		// Disable automatic network retries; only the status hook can retry.
		shouldRetry: () => false,
	},
	hooks: {
		// Retry from headers alone, without waiting for an error body.
		afterResponse: [
			({ response, retryCount, options }) => {
				if (
					retryCount < options.retry.limit &&
					[500, 502, 503, 504].includes(response.status) &&
					!response.headers.has('Retry-After')
				) {
					return ky.retry();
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
