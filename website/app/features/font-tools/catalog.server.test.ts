import { expect, it } from 'vitest';

import { serveApi } from '../../../test/api';
import { loadCatalogFont } from './catalog.server';

const base = '/v1/families/abel';

const load = (query: string) =>
	loadCatalogFont(new URL(`https://fontsource.test/tools/optimizer${query}`));

const sha256 = 'a'.repeat(64);
const source = {
	sha256,
	filename: 'Abel.ttf',
	downloadUrl: `/v1/sources/${sha256}`,
};
const original = {
	sha256,
	filename: source.filename,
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
});

it('resolves the requested original only within the chosen family', async () => {
	serveApi(base, family);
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

const record = (file: unknown) => Response.json({ ...family, sources: [file] });

it.each([
	['missing family', 404, new Response(null, { status: 404 })],
	['gateway failure', 503, new Response(null, { status: 502 })],
	['empty response', 503, new Response(null, { status: 204 })],
	['null record', 503, Response.json(null)],
	['invalid digest', 503, record({ ...original, sha256: 'bad' })],
	['incomplete source', 503, record({ sha256 })],
] as const)(
	'%s returns %i without falling back to the full family',
	async (_scenario, status, response) => {
		serveApi(base, response);
		expect(await load('?font=abel')).toMatchObject({
			init: { status, headers: { 'Cache-Control': 'no-store' } },
		});
	},
);
