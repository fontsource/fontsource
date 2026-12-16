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
	return instance;
}

configure(client);

export function createClient(config: Config = {}) {
	return configure(
		createFetchClient({ ...client.getConfig(), ...config, throwOnError: true }),
	);
}
