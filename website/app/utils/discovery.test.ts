import { observable } from '@legendapp/state';
import { describe, expect, it } from 'vitest';

import { DEFAULT_SEARCH_INDEX } from './algolia-client';
import { getDiscoveryPages, previewLanguageCounts } from './discovery';
import { createPageSearchState, routing } from './search-config';

const counts = {
	languages: { ar_Arab: 10, kn_Knda: 9 },
	subsets: {
		arabic: 55,
		cyrillic: 20,
		latin: 2000,
		kannada: 55,
		math: 77,
	},
	categories: {
		icons: 8,
		other: 17,
		serif: 10,
	},
	classifications: { serif: 11, 'slab-serif': 2 },
	tags: { 'sans/geometric': 12, 'slab/geometric': 2, 'unknown/tag': 30 },
	variable: 10,
};

const taxonomy = {
	classifications: {
		serif: { label: 'Serif' },
		'slab-serif': { label: 'Slab Serif' },
		symbols: { label: 'Symbols' },
	},
	tags: {
		'sans/geometric': { label: 'Geometric' },
		'slab/geometric': { label: 'Geometric' },
		'theme/blackletter': { label: 'Blackletter' },
	},
	tagGroups: {
		sans: { label: 'Sans Serif' },
		slab: { label: 'Slab Serif' },
		theme: { label: 'Theme' },
	},
};

describe('discovery pages', () => {
	it('publishes populated taxonomy pages while retaining language thresholds', () => {
		expect(
			getDiscoveryPages(counts, taxonomy).map((page) => page.path),
		).toEqual([
			'/languages/arabic',
			'/languages/cyrillic',
			'/tags/sans/geometric',
			'/tags/slab/geometric',
			'/categories/icons',
			'/categories/serif',
			'/categories/slab-serif',
			'/variable-fonts',
		]);
	});

	it('uses the language picker filter except for script and regional subsets', () => {
		const pages = getDiscoveryPages(counts, taxonomy);
		expect(
			pages.find((page) => page.path === '/languages/arabic'),
		).toMatchObject({
			count: 10,
			routeState: { languages: 'ar_Arab' },
		});
		expect(
			pages.find((page) => page.path === '/languages/cyrillic'),
		).toMatchObject({
			count: 20,
			routeState: { subsets: 'cyrillic' },
		});
	});

	it('links the two Chinese writing systems only when both pages qualify', () => {
		const chinesePages = (traditional: number) =>
			getDiscoveryPages(
				{ ...counts, languages: { zh_Hans: 10, zh_Hant: traditional } },
				taxonomy,
			).filter((page) => page.routeState.languages);
		expect(chinesePages(9).map((page) => page.alternative)).toEqual([
			undefined,
		]);
		expect(
			chinesePages(10).map((page) => [page.path, page.alternative?.path]),
		).toEqual([
			['/languages/chinese-simplified', '/languages/chinese-traditional'],
			['/languages/chinese-traditional', '/languages/chinese-simplified'],
		]);
	});

	it.each(['', '?languages=', '?languages=fr_Latn'])(
		'keeps the Arabic refinement on /languages/arabic%s',
		(query) => {
			const page = getDiscoveryPages(counts, taxonomy).find(
				({ path }) => path === '/languages/arabic',
			);
			const { router, stateMapping } = routing(
				`https://fontsource.org/languages/arabic${query}`,
				observable(createPageSearchState(page)),
				page,
			);
			const state = stateMapping?.routeToState(router?.read() ?? {});
			expect(state?.[DEFAULT_SEARCH_INDEX].refinementList).toEqual({
				languageIds: ['ar_Arab'],
			});
		},
	);

	it('counts only listed families for both indexed and search-only languages in previews', () => {
		expect(
			previewLanguageCounts(
				{
					families: ['one', 'two', 'retired'],
					groups: [
						{ languages: ['pa_Arab', 'ur_Arab'], members: [0, 2] },
						{ languages: ['ar_Arab'], members: [0, 1] },
					],
				},
				[{ id: 'two' }, { id: 'one' }],
			),
		).toEqual({ pa_Arab: 1, ur_Arab: 1, ar_Arab: 2 });
	});

	it('keeps sparse taxonomy pages available and distinguishes identical tag labels', () => {
		const pages = getDiscoveryPages(counts, taxonomy);
		expect(
			pages.find((page) => page.path === '/tags/slab/geometric'),
		).toMatchObject({
			heading: 'Geometric Slab Serif Fonts',
			count: 2,
			routeState: { tags: 'slab/geometric' },
		});
		expect(
			pages.find((page) => page.path === '/tags/sans/geometric'),
		).toMatchObject({
			heading: 'Geometric Sans Serif Fonts',
			count: 12,
			routeState: { tags: 'sans/geometric' },
		});
		expect(
			pages.find((page) => page.path === '/categories/slab-serif'),
		).toMatchObject({ count: 2 });
		expect(pages.map((page) => page.path)).not.toEqual(
			expect.arrayContaining(['/tags/unknown/tag']),
		);
		expect(
			pages.find((page) => page.path === '/tags/theme/blackletter'),
		).toBeUndefined();
		expect(
			pages.find((page) => page.path === '/categories/symbols'),
		).toBeUndefined();
	});

	it('uses classification counts and filters while preserving the legacy icons category', () => {
		const pages = getDiscoveryPages(counts, taxonomy);
		expect(
			pages.find((page) => page.path === '/categories/serif'),
		).toMatchObject({ count: 11, routeState: { classifications: 'serif' } });
		expect(
			pages.find((page) => page.path === '/categories/icons'),
		).toMatchObject({ count: 8, routeState: { category: 'icons' } });
	});
});
