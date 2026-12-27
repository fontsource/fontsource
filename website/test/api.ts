import { http, server } from '@fontsource-utils/testing/http';
import { vi } from 'vitest';

// Exercise the generated client over HTTP without a Worker service binding.
vi.mock('cloudflare:workers', () => ({ env: {} }));

export function serveApi(path: string, body: unknown) {
	server.use(
		http.get(`https://api.fontsource.org${path}`, () =>
			body instanceof Response ? body.clone() : Response.json(body),
		),
	);
}
