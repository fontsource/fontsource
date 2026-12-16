import assert from 'node:assert/strict';
import it from 'node:test';

import {
	createClient,
	getCssFile,
	getFont,
	getRegistrySource,
} from '../src/index.ts';

it('uses production by default and preserves HTTP status and the API error body', async () => {
	await assert.rejects(
		getFont(
			{ id: 'missing' },
			{
				fetch: async (input) => {
					assert.equal(
						new Request(input).url,
						'https://api.fontsource.org/v1/fonts/missing',
					);
					return Response.json({ error: 'Not found' }, { status: 404 });
				},
			},
		),
		{
			name: 'ApiError',
			status: 404,
			message: 'Not found',
			body: { error: 'Not found' },
		},
	);
});

it('does not turn transport failures into HTTP errors or retry them', async () => {
	const failure = new TypeError('offline');
	let requests = 0;
	const client = createClient({
		fetch: async () => {
			requests++;
			throw failure;
		},
	});
	await assert.rejects(
		getFont({ id: 'roboto' }, { client }),
		(error) => error === failure,
	);
	assert.equal(requests, 1);
});

it('preserves cancellation while reading an error response', async () => {
	const failure = new DOMException('Cancelled', 'AbortError');
	const fetch = async () =>
		new Response(
			new ReadableStream({
				start(controller) {
					controller.error(failure);
				},
			}),
			{ status: 404 },
		);
	await assert.rejects(
		getFont({ id: 'roboto' }, { fetch }),
		(error) => error === failure,
	);
});

it('decodes font bytes and CSS through a custom transport', async () => {
	const client = createClient({
		baseUrl: 'https://example.org',
		fetch: async (input) => {
			const url = new URL(new Request(input).url);
			assert.equal(url.origin, 'https://example.org');
			return url.pathname.startsWith('/css/')
				? new Response('@font-face {}', {
						headers: { 'Content-Type': 'text/css' },
					})
				: new Response(Uint8Array.of(255), {
						headers: { 'Content-Type': 'font/ttf' },
					});
		},
	});
	const font = await getRegistrySource({ sha256: 'a'.repeat(64) }, { client });
	assert.deepEqual(await font.bytes(), Uint8Array.of(255));
	assert.equal(
		await getCssFile({ tag: 'roboto', file: 'index.css' }, { client }),
		'@font-face {}',
	);
});
