import { expect, it, vi } from 'vitest';

import type { PublishedPackages } from '../../api/shared/published-packages.ts';
import type { Family } from './schema.ts';
import { languageIndexVersion, projectPublishedRecord } from './search.ts';

const roboto = {
	family: 'Roboto',
	subsets: [
		'cyrillic',
		'cyrillic-ext',
		'greek',
		'greek-ext',
		'latin',
		'latin-ext',
		'math',
		'symbols',
		'vietnamese',
	],
	weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
	styles: ['italic', 'normal'] as ('italic' | 'normal')[],
	category: 'sans-serif' as const,
	defSubset: 'latin',
	lastModified: '2026-02-19',
};

const familyRecord = {
	family: 'Roboto',
	designer: 'Designer',
	classifications: ['sans-serif' as const],
	tags: ['sans/geometric', 'purpose/easy-reading', 'sans/geometric'],
	languages: ['ja_Jpan', 'ja_Hira', 'zh_Hant'],
};

const registry = {
	legacy: { roboto },
	languages: {},
	languageIndexVersion:
		'a014ea07a0e77dcf1e38f4ce8063f7ab9ac42b92fb517794e6b520073161f23f',
	families: new Map([['roboto', familyRecord]]),
	taxonomy: {
		classifications: {
			'sans-serif': { label: 'Sans Serif' },
			'slab-serif': { label: 'Slab Serif' },
		},
		tags: {
			'sans/geometric': { label: 'Geometric' },
			'purpose/easy-reading': { label: 'Easy Reading' },
		},
	},
};

const legacy = { static: '5.2.0', variable: '5.2.1' };

it('adds registry facets and curated tags without changing V5 fields', async () => {
	const record = await projectPublishedRecord(
		'roboto',
		legacy,
		registry,
		123,
		7,
	);

	expect(record).toEqual({
		...roboto,
		objectID: 'roboto',
		variable: true,
		lastModified: 1771459200,
		downloadMonth: 123,
		randomIndex: 7,
		displayName: 'Roboto',
		designer: 'Designer',
		classifications: ['sans-serif'],
		classificationLabels: ['Sans Serif'],
		tags: ['purpose/easy-reading', 'sans/geometric'],
		tagLabels: ['Easy Reading', 'Geometric'],
		languageIds: ['ja_Jpan', 'ja_Hira', 'zh_Hant'],
		languageIndexVersion: registry.languageIndexVersion,
	});
});

it('selects one sampled language without changing refinement membership', async () => {
	const languages = {
		zz_Jpan: { script: 'Jpan', sampleText: { short: 'Z' } },
		ja_Jpan: { script: 'Jpan', sampleText: { short: '日本語' } },
	};
	const project = (overrides: Partial<Family> = {}) => {
		const family = {
			...familyRecord,
			primaryScript: 'Jpan',
			languages: ['zz_Jpan', 'ja_Jpan'],
			...overrides,
		};
		const families = new Map([['roboto', family]]);
		return projectPublishedRecord(
			'roboto',
			legacy,
			{ ...registry, languages, families },
			0,
			0,
		);
	};

	expect(await project()).toMatchObject({
		preview: { primaryLanguage: 'ja_Jpan' },
		languageIds: ['zz_Jpan', 'ja_Jpan'],
	});

	const preferred = await project({ primaryLanguage: 'zz_Jpan' });
	expect(preferred.preview?.primaryLanguage).toBe('zz_Jpan');
	expect((await project({ languages: [] })).preview).toBeUndefined();

	const curated = await project({
		sampleText: { short: 'Aa', long: 'Longer' },
	});
	expect(curated.preview?.sampleText).toEqual({ short: 'Aa' });
});

it('keeps verified V5 families that are missing from the registry', async () => {
	const record = await projectPublishedRecord(
		'roboto',
		legacy,
		{ ...registry, families: new Map() },
		1,
		2,
	);

	expect(record).toMatchObject({
		objectID: 'roboto',
		classifications: [],
		tags: [],
		languageIds: [],
		languageIndexVersion: registry.languageIndexVersion,
	});
});

it('language index fingerprints ignore family and language ordering', () => {
	const families = new Map([
		['b', { languages: ['zh_Hant', 'ja_Hira'] }],
		['a', { languages: [] }],
	]);
	const reordered = new Map([
		['a', { languages: [] }],
		['b', { languages: ['ja_Hira', 'zh_Hant'] }],
	]);
	expect(languageIndexVersion(families)).toBe(languageIndexVersion(reordered));
	expect(languageIndexVersion(families)).toBe(
		'4d3f366c8d932a100f360a06b5467984c449a115b5c967ced2adec85f9080ef5',
	);
	expect(families.get('b')?.languages).toEqual(['zh_Hant', 'ja_Hira']);
});

it('language index fingerprints change when any registry membership changes', () => {
	const families = new Map([['a', { languages: ['ja_Hira'] }]]);
	const version = languageIndexVersion(families);
	families.set('a', { languages: ['zh_Hant'] });
	expect(languageIndexVersion(families)).not.toBe(version);
	families.set('a', { languages: ['ja_Hira'] });
	families.set('unpackaged-family', { languages: [] });
	expect(languageIndexVersion(families)).not.toBe(version);
});

it('projects published package outputs with frozen defaults and current registry facets', async () => {
	const fetchMock = vi
		.spyOn(globalThis, 'fetch')
		.mockImplementation(async (input) => {
			const variable = String(input).includes('/variable/');
			return Response.json({
				manifest: {
					family: 'Build-time family',
					sourceModified: '2026-01-01',
					faces: variable
						? [{ subset: 'greek', weight: '300 700', style: 'oblique -10deg' }]
						: [{ subset: 'full', weight: 400, style: 'normal' }],
				},
				metadata: {
					symbols: variable ? { inputModes: ['name-ligature'] } : undefined,
					distribution: {
						characters: variable
							? { type: 'subsets', defaultSubset: 'greek' }
							: { type: 'all' },
					},
				},
			});
		});

	const project = (
		versions: PublishedPackages[string],
		classifications: Family['classifications'],
	) => {
		const families = new Map([
			['roboto', { ...familyRecord, classifications }],
		]);
		return projectPublishedRecord(
			'roboto',
			versions,
			{ ...registry, families },
			12,
			0,
		);
	};

	try {
		const staticOnly = await project({ static: '6.0.0' }, ['slab-serif']);
		expect(staticOnly).toMatchObject({
			family: 'Roboto',
			category: 'serif',
			classificationLabels: ['Slab Serif'],
			variable: false,
			defSubset: 'full',
			subsets: ['full'],
			styles: ['normal'],
			weights: [400],
			lastModified: 1767225600,
		});

		const variableOnly = await project({ variable: '6.0.1' }, []);
		expect(variableOnly).toMatchObject({
			category: 'icons',
			variable: true,
			defSubset: 'greek',
			subsets: ['greek'],
			styles: ['italic'],
			weights: [300, 400, 500, 600, 700],
		});

		const both = await project({ static: '6.0.0', variable: '6.0.1' }, [
			'sans-serif',
		]);
		expect(both).toMatchObject({
			category: 'sans-serif',
			variable: true,
			defSubset: 'full',
			subsets: ['full', 'greek'],
			styles: ['italic', 'normal'],
			weights: [300, 400, 500, 600, 700],
		});

		const mixed = await project({ static: '5.2.0', variable: '6.0.1' }, [
			'sans-serif',
		]);
		expect(mixed).toMatchObject({
			family: 'Roboto',
			category: 'sans-serif',
			variable: true,
			styles: ['italic', 'normal'],
			defSubset: 'latin',
			subsets: roboto.subsets,
			weights: roboto.weights,
			lastModified: 1771459200,
		});
	} finally {
		fetchMock.mockRestore();
	}
});
