import timers from 'node:timers/promises';

import { expect, it, vi } from 'vitest';

import { fetchRegistryInput } from './index.ts';

it.each([
	{ statuses: [500, 200], expected: 200 },
	{ statuses: [429, 502, 503, 500, 504], expected: 504 },
	{ statuses: [404], expected: 404 },
])('bounds registry retries for $statuses', async ({ statuses, expected }) => {
	vi.useFakeTimers();
	const request = vi.spyOn(globalThis, 'fetch');
	try {
		request.mockRejectedValue(new Error('unexpected retry'));
		for (const status of statuses) {
			request.mockResolvedValueOnce(
				new Response(null, {
					status,
					headers: status === 429 ? { 'Retry-After': '2' } : {},
				}),
			);
		}
		const url = new URL('https://example.com/family?revision=abc');
		const result = fetchRegistryInput(url);
		await vi.advanceTimersByTimeAsync(statuses[0] === 429 ? 1999 : 0);
		expect(request).toHaveBeenCalledTimes(1);
		await vi.runAllTimersAsync();
		expect((await result).status).toBe(expected);
		expect(request.mock.calls.map(([input]) => new Request(input).url)).toEqual(
			statuses.map(() => url.href),
		);
	} finally {
		request.mockRestore();
		vi.useRealTimers();
	}
});

it.each(['https://api.fontsource.org', 'https://registry.npmjs.org'])(
	'pauses concurrent reads from %s but not other origins on 429',
	async (origin) => {
		vi.useFakeTimers({ now: 0 });
		// Vitest doesn't advance node:timers/promises.
		const sleep = vi
			.spyOn(timers, 'setTimeout')
			.mockImplementation(
				(ms) =>
					new Promise((resolve) => setTimeout(() => resolve(undefined), ms)),
			);
		const request = vi
			.spyOn(globalThis, 'fetch')
			.mockResolvedValueOnce(new Response(null, { status: 429 }))
			.mockResolvedValueOnce(
				new Response(null, { status: 429, headers: { 'Retry-After': '100' } }),
			)
			.mockImplementation(async () => new Response('ok'));
		try {
			const first = fetchRegistryInput(new URL(`${origin}/a`));
			// A concurrent 429 must extend the first request's five-second retry.
			const second = fetchRegistryInput(new URL(`${origin}/b`));
			await vi.advanceTimersByTimeAsync(0);
			const third = fetchRegistryInput(new URL(`${origin}/c`));
			await fetchRegistryInput(new URL('https://example.com/other'));
			await vi.advanceTimersByTimeAsync(99_999);
			expect(request).toHaveBeenCalledTimes(3);
			await vi.advanceTimersByTimeAsync(1);
			expect(
				(await Promise.all([first, second, third])).map((r) => r.status),
			).toEqual([200, 200, 200]);
			expect(request).toHaveBeenCalledTimes(6);
		} finally {
			sleep.mockRestore();
			request.mockRestore();
			vi.useRealTimers();
		}
	},
);

it('honors caller cancellation when applying the download deadline', async () => {
	const signal = AbortSignal.abort();
	await expect(
		fetchRegistryInput(new URL('data:text/plain,font'), { signal }),
	).rejects.toBe(signal.reason);
});

it('retries a stalled registry request', async () => {
	vi.useFakeTimers();
	const request = vi
		.spyOn(globalThis, 'fetch')
		.mockImplementationOnce(() => new Promise(() => {}))
		.mockResolvedValueOnce(new Response('ok'));
	try {
		const response = fetchRegistryInput(new URL('https://example.com/font'));
		await vi.advanceTimersByTimeAsync(31_000);
		expect(await (await response).text()).toBe('ok');
		expect(request).toHaveBeenCalledTimes(2);
	} finally {
		request.mockRestore();
		vi.useRealTimers();
	}
});
