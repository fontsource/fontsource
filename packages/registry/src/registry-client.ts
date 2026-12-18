import { ApiError } from '@fontsource-utils/api';
import ky, { isNetworkError, isTimeoutError } from 'ky';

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

const retryStatuses = [429, 500, 502, 503, 504];

export function isTransientRegistryError(error: unknown) {
	return (
		isNetworkError(error) ||
		isTimeoutError(error) ||
		(error instanceof DOMException && error.name === 'TimeoutError') ||
		(error instanceof ApiError && retryStatuses.includes(error.status))
	);
}

const registry = ky.create({
	timeout: 30_000,
	throwHttpErrors: false,
	retry: {
		limit: 4,
		retryOnTimeout: true,
		jitter: true,
	},
	hooks: {
		// Retry from headers alone, without waiting for an error body.
		afterResponse: [
			({ response, retryCount, options }) => {
				if (
					retryCount >= options.retry.limit ||
					!retryStatuses.includes(response.status)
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

export function fetchRegistryInput(
	url: URL | Request,
	options: Pick<RequestInit, 'redirect' | 'signal'> = {},
) {
	// Ky retries before headers. Bound the entire download too, including streamed bodies.
	const signals = [AbortSignal.timeout(90_000)];
	if (url instanceof Request) {
		signals.push(url.signal);
	}
	if (options.signal) {
		signals.push(options.signal);
	}
	return registry.get(url, { ...options, signal: AbortSignal.any(signals) });
}
