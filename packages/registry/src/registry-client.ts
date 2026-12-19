import timers from 'node:timers/promises';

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

// A rate limit applies to the downloader, not just the file that hit it.
const registryOrigin = 'https://api.fontsource.org';
let resumeAt = 0;

async function waitForRegistry({ request }: { request: Request }) {
	while (resumeAt > Date.now()) {
		await timers.setTimeout(resumeAt - Date.now(), undefined, {
			signal: request.signal,
		});
	}
}

function retryAfter(response: Response) {
	const header = response.headers.get('Retry-After');
	if (!header) {
		return undefined;
	}
	const ms = /^\d+$/.test(header)
		? Number(header) * 1000
		: Date.parse(header) - Date.now();
	return Number.isNaN(ms) ? undefined : Math.max(0, ms);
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
			({ request, response, retryCount, options }) => {
				if (!retryStatuses.includes(response.status)) {
					return;
				}
				let delay = retryAfter(response);
				if (
					response.status === 429 &&
					new URL(request.url).origin === registryOrigin
				) {
					delay = Math.max(delay ?? 0, 5000 * 2 ** retryCount);
					// A longer server delay stops this read, but still slows its peers.
					resumeAt = Math.max(resumeAt, Date.now() + Math.min(delay, 120_000));
					if (delay > 120_000) {
						return;
					}
				} else if (delay !== undefined && delay > 60_000) {
					return;
				}
				if (retryCount < options.retry.limit) {
					return delay === undefined ? ky.retry() : ky.retry({ delay });
				}
			},
		],
	},
});

const fontsource = registry.extend({
	hooks: {
		beforeRequest: [waitForRegistry],
		beforeRetry: [waitForRegistry],
	},
});

export function fetchRegistryInput(
	url: URL | Request,
	options: Pick<RequestInit, 'redirect' | 'signal'> = {},
) {
	// Ky retries before headers. Bound the entire download too, including streamed bodies.
	const target = url instanceof URL ? url : new URL(url.url);
	const own = target.origin === registryOrigin;
	const signals = [AbortSignal.timeout(own ? 300_000 : 90_000)];
	if (url instanceof Request) {
		signals.push(url.signal);
	}
	if (options.signal) {
		signals.push(options.signal);
	}
	return (own ? fontsource : registry).get(url, {
		...options,
		signal: AbortSignal.any(signals),
	});
}
