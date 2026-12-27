import { expect, it, vi } from 'vitest';

import { loadCatalogFont } from './catalog.server';

vi.mock('cloudflare:workers', () => ({ env: {} }));

const load = (query: string) =>
	loadCatalogFont(new URL(`https://fontsource.test/tools/optimizer${query}`));

const sha256 = 'a'.repeat(64);
const source = { sha256, filename: 'Abel.ttf', downloadUrl: '/original.ttf' };
const original = {
	...source,
	size: 32000,
	path: 'ofl/abel/Abel.ttf',
	extra: true,
};
const family = {
	id: 'abel',
	family: 'Abel',
	previewSource: 'b'.repeat(64),
	// New Workers may add fields before the website updates.
	license: { text: 'Open license', extra: true },
	sources: [
		original,
		{ ...original, sha256: 'b'.repeat(64), filename: 'Other.ttf' },
	],
};

it('opens local files without querying the registry and rejects invalid links', async () => {
	using catalog = vi
		.spyOn(globalThis, 'fetch')
		.mockRejectedValue(new Error('Unexpected fetch'));
	expect(await load('')).toBeNull();
	for (const query of [
		'?font=../other',
		`?font=${'a'.repeat(97)}`,
		`?font=abel&source=${sha256}&source=${sha256}`,
		'?font=abel&font=inter',
		'?source=abc',
		'?font=abel&source=unknown',
	]) {
		expect(await load(query)).toMatchObject({
			init: { status: 400, headers: { 'Cache-Control': 'no-store' } },
		});
	}
	expect(catalog).not.toHaveBeenCalled();
});

it('resolves the requested original only within the chosen family', async () => {
	using _catalog = vi
		.spyOn(globalThis, 'fetch')
		.mockImplementation(async () => Response.json(family));
	expect(await load(`?font=abel&source=${sha256}`)).toEqual({
		id: 'abel',
		family: 'Abel',
		license: 'Open license',
		source,
	});
	expect(await load(`?font=abel&source=${'f'.repeat(64)}`)).toMatchObject({
		init: { status: 404 },
	});
});

it('retries the full family on older Workers and preserves a missing family', async () => {
	const missing = () => new Response(null, { status: 404 });
	using catalog = vi
		.spyOn(globalThis, 'fetch')
		.mockResolvedValueOnce(missing())
		.mockResolvedValueOnce(Response.json(family))
		.mockImplementation(async () => missing());
	expect(await load(`?font=abel&source=${sha256}`)).toMatchObject({
		license: 'Open license',
		source,
	});
	const base = 'https://api.fontsource.org/v1/registry/families/abel';
	expect(catalog.mock.calls.map(([request]) => request)).toMatchObject([
		{ url: `${base}/sources` },
		{ url: base },
	]);
	expect(await load('?font=abel')).toMatchObject({ init: { status: 404 } });
});

const record = (file: unknown) => Response.json({ ...family, sources: [file] });

it.each([
	['gateway failure', 503, new Response(null, { status: 502 })],
	['empty response', 503, new Response(null, { status: 204 })],
	['null record', 503, Response.json(null)],
	['invalid digest', 503, record({ ...original, sha256: 'bad' })],
	['incomplete source', 503, record({ sha256 })],
] as const)(
	'%s returns %i without a second registry request',
	async (_scenario, status, response) => {
		using catalog = vi
			.spyOn(globalThis, 'fetch')
			.mockResolvedValue(response.clone());
		expect(await load('?font=abel')).toMatchObject({
			init: { status, headers: { 'Cache-Control': 'no-store' } },
		});
		expect(catalog).toHaveBeenCalledTimes(1);
		expect(catalog.mock.calls[0][0]).toMatchObject({
			url: 'https://api.fontsource.org/v1/registry/families/abel/sources',
		});
	},
);
