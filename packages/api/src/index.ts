import {
	type Client,
	createClient as createFetchClient,
	type Config as FetchConfig,
} from './generated/client/index.ts';
import { client } from './generated/client.gen.ts';

export * from './generated/index.ts';
export type { Client };
// Only per-operation options can change the inferred result and error types.
export type Config = Omit<
	FetchConfig,
	'throwOnError' | 'parseAs' | 'responseStyle'
>;

export class ApiError extends Error {
	readonly status: number;
	readonly response: Response;
	readonly body: unknown;

	constructor(response: Response, body: unknown) {
		const message =
			body && typeof body === 'object' && 'error' in body ? body.error : body;
		super(
			typeof message === 'string' && message
				? message
				: response.statusText || `HTTP ${response.status}`,
		);
		this.name = 'ApiError';
		this.status = response.status;
		this.response = response;
		this.body = body;
	}
}

// Hey API falls back to JSON for unrecognized media types, including font/*.
function configure(instance: Client) {
	instance.interceptors.response.use((response, _request, options) => {
		if (
			options.parseAs === 'auto' &&
			response.headers.get('content-type')?.startsWith('font/')
		) {
			options.parseAs = 'blob';
		}
		return response;
	});
	instance.interceptors.error.use((error, response, _request, options) => {
		// Only wrap decoded HTTP failures, not aborted reads or typed error results.
		if (
			!response ||
			response.ok ||
			error instanceof Error ||
			options.throwOnError === false
		) {
			return error;
		}
		return new ApiError(response, error);
	});
	return instance;
}

configure(client);

export function createClient(config: Config = {}) {
	return configure(
		createFetchClient({ ...client.getConfig(), ...config, throwOnError: true }),
	);
}
