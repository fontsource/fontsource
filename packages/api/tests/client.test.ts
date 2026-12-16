import assert from 'node:assert/strict';
import it from 'node:test';

import {
	createClient,
	getCssFile,
	getFont,
	getRegistrySource,
} from '../src/index.ts';

it('uses production by default and throws the API error body', async () => {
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
		{ error: 'Not found' },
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
