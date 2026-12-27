import { http, server } from '@fontsource-utils/testing/http';
import { mockNpmClock } from '@fontsource-utils/testing/npm';
import { expect, it } from 'vitest';

import { fetchRegistryInput } from './index.ts';

it('limits npm reads without blocking Fontsource or ignoring cancellation', async () => {
	mockNpmClock();
	const npm = 'https://registry.npmjs.org';
	const registry = 'https://api.fontsource.org';
	server.use(
		http.get(
			`${npm}/limited`,
			() =>
				new Response(null, { status: 429, headers: { 'Retry-After': '121' } }),
		),
		http.get(`${registry}/family`, () => new Response('ok')),
	);

	const limited = await fetchRegistryInput(new URL('/limited', npm));
	expect(limited.status).toBe(429);

	const controller = new AbortController();
	const paused = fetchRegistryInput(new URL('/other', npm), {
		signal: controller.signal,
	});
	try {
		const family = await fetchRegistryInput(new URL('/family', registry));
		expect(await family.text()).toBe('ok');
	} finally {
		controller.abort();
	}
	await expect(paused).rejects.toMatchObject({ name: 'AbortError' });
});
