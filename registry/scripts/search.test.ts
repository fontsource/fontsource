import { expect, test as it, vi } from 'vitest';

import {
	languageIndexVersion,
	projectPublishedRecord,
	projectRecord,
} from './search.ts';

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
	variable: true,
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
		classifications: { 'sans-serif': { label: 'Sans Serif' } },
		tags: {
			'sans/geometric': { label: 'Geometric' },
			'purpose/easy-reading': { label: 'Easy Reading' },
		},
	},
};

it('adds registry facets and curated tags without changing legacy fields', () => {
	const record = projectRecord('roboto', roboto, registry, 123, 7);
	expect(record).toMatchObject({
		objectID: 'roboto',
		family: roboto.family,
		subsets: roboto.subsets,
		weights: roboto.weights,
		styles: roboto.styles,
		defSubset: roboto.defSubset,
		category: roboto.category,
		variable: Boolean(roboto.variable),
		downloadMonth: 123,
		randomIndex: 7,
		languageIndexVersion: registry.languageIndexVersion,
	});
	expect(record.tags).toEqual(['purpose/easy-reading', 'sans/geometric']);
	expect(record.tagLabels).toEqual(['Easy Reading', 'Geometric']);
	expect(record.classificationLabels).toEqual(['Sans Serif']);
	expect(record.languageIds).toEqual(['ja_Jpan', 'ja_Hira', 'zh_Hant']);
});

it('selects one sampled language without changing refinement membership', () => {
	const family = {
		...familyRecord,
		primaryScript: 'Jpan',
		languages: ['zz_Jpan', 'ja_Jpan'],
	};
	const languages = {
		zz_Jpan: { script: 'Jpan', sampleText: { short: 'Z' } },
		ja_Jpan: { script: 'Jpan', sampleText: { short: '日本語' } },
	};
	const project = (
		overrides: Partial<
			typeof family & {
				primaryLanguage: string;
				sampleText: { short: string; long: string };
			}
		> = {},
	) =>
		projectRecord(
			'roboto',
			roboto,
			{
				...registry,
				languages,
				families: new Map([['roboto', { ...family, ...overrides }]]),
			},
			0,
			0,
		);

	expect(project()).toMatchObject({
		preview: { primaryLanguage: 'ja_Jpan' },
		languageIds: ['zz_Jpan', 'ja_Jpan'],
	});
	expect(project({ primaryLanguage: 'zz_Jpan' }).preview?.primaryLanguage).toBe(
		'zz_Jpan',
	);
	expect(project({ languages: [] }).preview).toBeUndefined();
	expect(
		project({ sampleText: { short: 'Aa', long: 'Longer' } }).preview
			?.sampleText,
	).toEqual({ short: 'Aa' });
});

it('retains legacy families missing from registry with empty facets', () => {
	const record = projectRecord(
		'google-sans',
		{ ...roboto, family: 'Google Sans' },
		registry,
		1,
		2,
	);
	expect(record.objectID).toBe('google-sans');
	expect(record.classifications).toEqual([]);
	expect(record.tags).toEqual([]);
	expect(record.languageIds).toEqual([]);
	expect(record.languageIndexVersion).toBe(registry.languageIndexVersion);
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
	try {
		expect({
			static: await projectPublishedRecord(
				'roboto',
				{ static: '6.0.0' },
				{
					...registry,
					families: new Map([
						[
							'roboto',
							{
								...familyRecord,
								classifications: ['slab-serif'],
							},
						],
					]),
					taxonomy: {
						...registry.taxonomy,
						classifications: { 'slab-serif': { label: 'Slab Serif' } },
					},
				},
				12,
				0,
			),
			variable: await projectPublishedRecord(
				'roboto',
				{ variable: '6.0.1' },
				{
					...registry,
					families: new Map([
						['roboto', { ...familyRecord, classifications: [] }],
					]),
				},
				12,
				0,
			),
			both: await projectPublishedRecord(
				'roboto',
				{ static: '6.0.0', variable: '6.0.1' },
				registry,
				12,
				0,
			),
			mixed: await projectPublishedRecord(
				'roboto',
				{ static: '5.2.0', variable: '6.0.1' },
				registry,
				12,
				0,
			),
		}).toMatchSnapshot();
	} finally {
		fetchMock.mockRestore();
	}
});
