import { onTestFinished, vi } from 'vitest';

import { http, server } from './http.ts';

const registry = 'https://registry.npmjs.org';

// Scope metadata to version lookups so this never shadows a tarball handler.
// Keys are paths like /@fontsource/abel/latest.
export function mockNpmRegistry() {
	const packages = new Map<string, unknown>();
	server.use(
		http.get(`${registry}/:scope/:name/:version`, ({ request }) => {
			const path = new URL(request.url).pathname;
			return packages.has(path)
				? Response.json(packages.get(path))
				: new Response(null, { status: 404 });
		}),
	);
	return packages;
}

export function serveTarball(path: string, bytes: Uint8Array) {
	server.use(
		http.get(`${registry}/${path}`, () => new Response(new Uint8Array(bytes))),
	);
}

// Keep an origin-wide cooldown in the past when the test returns to real time.
export function mockNpmClock() {
	vi.useFakeTimers({ now: 0, toFake: ['Date'] });
	onTestFinished(() => {
		vi.useRealTimers();
	});
}
