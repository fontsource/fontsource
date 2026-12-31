import timers from 'node:timers/promises';

import { ApiError } from '@fontsource-utils/api';
import ky, {
	type AfterResponseState,
	isNetworkError,
	isTimeoutError,
} from 'ky';

const retryStatuses = [429, 500, 502, 503, 504];

function retryable(response: Response) {
	return (
		retryStatuses.includes(response.status) &&
		response.headers.get('X-Fontsource-Package-Error') !== 'invalid'
	);
}

export function registryFailure(error: unknown) {
	if (
		isTimeoutError(error) ||
		(error instanceof DOMException && error.name === 'TimeoutError')
	) {
		return 'timeout';
	}
	if (isNetworkError(error)) {
		return 'network';
	}
	if (error instanceof ApiError && retryable(error.response)) {
		return 'http';
	}
	return undefined;
}

export function isTransientRegistryError(error: unknown) {
	return registryFailure(error) !== undefined;
}

// A rate limit applies to the downloader, not just the file that hit it.
export const registryOrigin = 'https://api.fontsource.org';
export const npmOrigin = 'https://registry.npmjs.org';

function cooldown() {
	let resumeAt = 0;
	return {
		pause(ms: number) {
			resumeAt = Math.max(resumeAt, Date.now() + ms);
		},
		async wait(signal?: AbortSignal) {
			while (resumeAt > Date.now()) {
				await timers.setTimeout(resumeAt - Date.now(), undefined, { signal });
			}
		},
	};
}

export const npmCooldown = cooldown();
const limits = new Map([
	[registryOrigin, cooldown()],
	[npmOrigin, npmCooldown],
]);

function waitForRegistry({ request }: { request: Request }) {
	return limits.get(new URL(request.url).origin)?.wait(request.signal);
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

// Keep the final response readable, including non-2xx bodies. Ky's default
// HTTPError handling consumes the body before retrying.
function retryRegistryRead({
	request,
	response,
	retryCount,
	options,
}: AfterResponseState) {
	if (!retryable(response)) {
		return;
	}

	const cooldown =
		response.status === 429 && limits.get(new URL(request.url).origin);
	let delay = retryAfter(response);
	if (cooldown) {
		delay = Math.max(delay ?? 0, 5000 * 2 ** retryCount);
		// A longer server delay stops this read, but still slows its peers.
		cooldown.pause(Math.min(delay, 120_000));
	}
	if (delay !== undefined && delay > (cooldown ? 120_000 : 60_000)) {
		return;
	}
	if (retryCount < options.retry.limit) {
		return ky.retry({ delay });
	}
	return undefined;
}

const registry = ky.create({
	timeout: 30_000,
	throwHttpErrors: false,
	retry: { limit: 4, retryOnTimeout: true, jitter: true },
	hooks: {
		beforeRequest: [waitForRegistry],
		beforeRetry: [waitForRegistry],
		afterResponse: [retryRegistryRead],
	},
});

export function fetchRegistryInput(
	url: URL | Request,
	options: Pick<RequestInit, 'redirect' | 'signal'> = {},
) {
	// Ky retries before headers. Bound the entire download too, including streamed bodies.
	const target = url instanceof URL ? url : new URL(url.url);
	const signals = [
		AbortSignal.timeout(limits.has(target.origin) ? 300_000 : 90_000),
	];
	if (url instanceof Request) {
		signals.push(url.signal);
	}
	if (options.signal) {
		signals.push(options.signal);
	}
	return registry.get(url, {
		...options,
		signal: AbortSignal.any(signals),
	});
}
