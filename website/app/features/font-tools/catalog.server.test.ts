import { getRegistryFamily } from '@fontsource-utils/api';
import { beforeEach, expect, it, vi } from 'vitest';

import { loadCatalogFont } from './catalog.server';

vi.mock('cloudflare:workers', () => ({ env: {} }));
vi.mock(import('@fontsource-utils/api'), async (original) => ({
	...(await original()),
	getRegistryFamily: vi.fn(),
}));
const catalog = vi.mocked(getRegistryFamily, { partial: true, deep: true });
const load = (query: string) =>
	loadCatalogFont(new URL(`https://fontsource.test/tools/optimizer${query}`));

beforeEach(() => vi.resetAllMocks());

it('opens local files without querying the registry and rejects invalid links', async () => {
	expect(await load('')).toBeNull();
	for (const query of [
		'?font=../other',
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
	const sha256 = 'a'.repeat(64);
	catalog.mockResolvedValue({
		id: 'abel',
		family: 'Abel',
		previewSource: 'b'.repeat(64),
		license: { text: 'Open license' },
		sources: [
			{
				sha256,
				filename: 'Abel.ttf',
				size: 32000,
				downloadUrl: '/original.ttf',
			},
		],
	});
	expect(await load(`?font=abel&source=${sha256}`)).toEqual({
		id: 'abel',
		family: 'Abel',
		license: 'Open license',
		source: { sha256, filename: 'Abel.ttf', downloadUrl: '/original.ttf' },
	});
	expect(await load(`?font=abel&source=${'f'.repeat(64)}`)).toMatchObject({
		init: { status: 404 },
	});
});

it('distinguishes a missing family from an unavailable registry', async () => {
	catalog
		.mockRejectedValueOnce(new Response(null, { status: 404 }))
		.mockRejectedValueOnce(new Error('offline'));
	expect(await load('?font=abel')).toMatchObject({ init: { status: 404 } });
	expect(await load('?font=abel')).toMatchObject({
		init: { status: 503, headers: { 'Cache-Control': 'no-store' } },
	});
});
