import type { Family } from '@fontsource-utils/formats/family';
import type { PublishedPackages } from '@fontsource-utils/formats/published-packages';
import { http, server } from '@fontsource-utils/testing/http';
import { expect, it } from 'vitest';

import { buildRecord } from './build.ts';
import { catalogPackages } from './publication.ts';
import {
	discoveryRecords,
	languageCounts,
	parseSearchRecords,
	searchRecord,
} from './search.ts';

const familyRecord = {
	status: 'active' as const,
	family: 'Roboto',
	designer: 'Designer',
	classifications: ['sans-serif' as const],
	tags: ['sans/geometric'],
	searchTags: ['purpose/easy-reading', 'sans/geometric'],
	languages: ['ja_Jpan', 'ja_Hira', 'zh_Hant'],
};

const registry = {
	axes: {},
	languages: {},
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

function serveRoboto() {
	server.use(
		http.get(
			'https://api.fontsource.org/v1/packages/roboto/:kind/:version',
			({ params }) => {
				const variable = params.kind === 'variable';
				const subset = variable ? 'greek' : 'full';
				const style = variable ? 'oblique -10deg' : 'normal';
				const weight = variable ? '300 700' : 400;
				return Response.json({
					id: 'roboto',
					kind: variable ? 'variable' : 'static',
					version: variable ? '6.0.1' : '6.0.0',
					manifest: {
						schemaVersion: 1,
						family: 'Build-time family',
						sourceModified: '2026-01-01',
						faces: [
							{
								subset,
								weight,
								style,
								isVariable: variable,
								sliceIndex: 0,
								unicodeRange: 'U+0020',
								axes: variable
									? [{ tag: 'wght', min: 300, max: 700, default: 400 }]
									: undefined,
								sources: [
									{ filename: 'roboto-example.woff2', format: 'woff2' },
								],
							},
						],
						entrypoints: { 'index.css': [0] },
					},
					metadata: {
						schemaVersion: 1,
						id: 'roboto',
						family: 'Build-time family',
						provider: 'google',
						category: variable ? 'icons' : 'serif',
						defaultSubset: subset,
						variable,
						weights: [weight],
						styles: [style],
						subsets: [subset],
					},
				});
			},
		),
	);
}

const fields = {
	family: 'Build-time family',
	variable: false,
	subsets: ['full'],
	weights: [400],
	styles: ['normal' as const],
	category: 'serif' as const,
	defSubset: 'full',
	lastModified: '2026-01-01',
};

it('adds registry facets and curated tags to published fields', () => {
	const record = searchRecord('roboto', fields, registry, 123, 7);

	expect(record).toEqual({
		family: 'Roboto',
		subsets: ['full'],
		weights: [400],
		styles: ['normal'],
		category: 'sans-serif',
		defSubset: 'full',
		objectID: 'roboto',
		variable: false,
		lastModified: 1767225600,
		downloadMonth: 123,
		randomIndex: 7,
		displayName: 'Roboto',
		designer: 'Designer',
		classifications: ['sans-serif'],
		classificationLabels: ['Sans Serif'],
		tags: ['purpose/easy-reading', 'sans/geometric'],
		tagLabels: ['Easy Reading', 'Geometric'],
		languageIds: ['ja_Jpan', 'ja_Hira', 'zh_Hant'],
	});
});

it('rejects incomplete or duplicate records before replacing the index', () => {
	const record = searchRecord('roboto', fields, registry, 123, 7);
	expect(() =>
		parseSearchRecords([{ objectID: 'roboto', randomIndex: 7 }]),
	).toThrow();
	expect(() => parseSearchRecords([record, record])).toThrow('duplicate');
});

it('delists only retired families, even when they have no replacements', () => {
	const record = (id: string, family: string) => ({
		...searchRecord(id, fields, registry, 0, 0),
		family,
		displayName: family,
		languageIds: ['ja_Jpan', 'ja_Jpan', 'ar_Arab'],
	});
	const sansita = record('sansita', 'Sansita');
	const swashed = record('sansita-swashed', 'Sansita Swashed');
	const legacy = { ...record('legacy', 'Legacy'), languageIds: ['ar_Arab'] };
	const rows = discoveryRecords(
		[
			record('retired', 'Retired'),
			record('sansita-one', 'Sansita One'),
			sansita,
			swashed,
			legacy,
		],
		{
			'sansita-one': {
				retired: true,
				replacements: ['sansita', 'sansita-swashed'],
			},
			legacy: { replacements: ['sansita'] },
			retired: { retired: true },
		},
	);
	expect(rows).toEqual([sansita, swashed, legacy]);
	expect(languageCounts(rows)).toEqual({ ja_Jpan: 2, ar_Arab: 3 });
});

it('selects one sampled language without changing refinement membership', () => {
	const languages = {
		ain_Jpan: {
			language: 'ain',
			name: 'Ainu',
			script: 'Jpan',
			sampleText: { short: 'Z' },
		},
		ja_Jpan: {
			language: 'ja',
			name: 'Japanese',
			script: 'Jpan',
			sampleText: { short: '日本語' },
		},
	};
	const project = (overrides: Partial<Family> = {}) => {
		const family = {
			...familyRecord,
			primaryScript: 'Jpan',
			languages: ['ain_Jpan', 'ja_Jpan'],
			...overrides,
		};
		const families = new Map([['roboto', family]]);
		return searchRecord(
			'roboto',
			fields,
			{ ...registry, languages, families },
			0,
			0,
		);
	};

	expect(project()).toMatchObject({
		preview: { primaryLanguage: 'ja_Jpan' },
		languageIds: ['ain_Jpan', 'ja_Jpan'],
	});

	const preferred = project({ primaryLanguage: 'ain_Jpan' });
	expect(preferred.preview?.primaryLanguage).toBe('ain_Jpan');
	expect(project({ languages: [] }).preview).toBeUndefined();

	const curated = project({
		sampleText: { short: 'Aa', long: 'Longer' },
	});
	expect(curated.preview).toEqual({ sampleText: { short: 'Aa' } });
	expect(parseSearchRecords([curated])).toEqual([curated]);
});

it('keeps published families that are missing from the registry', () => {
	const record = searchRecord(
		'roboto',
		fields,
		{ ...registry, families: new Map() },
		1,
		2,
	);

	expect(record).toMatchObject({
		objectID: 'roboto',
		classifications: [],
		tags: [],
		languageIds: [],
	});
});

it('selects only manifest-backed scopes from the release ledger', () => {
	const promoted = { static: '6.0.0' };
	expect(
		catalogPackages({
			mixed: { static: '5.3.3', variable: '6.0.1' },
			archived: { static: '5.1.0' },
			current: promoted,
		}),
	).toEqual({ mixed: { variable: '6.0.1' }, current: promoted });
	expect(() => catalogPackages({ archived: { static: '5.1.0' } })).toThrow();
});

it('projects published package outputs with frozen defaults and current registry facets', async () => {
	serveRoboto();
	const project = (
		versions: PublishedPackages[string],
		classifications: Family['classifications'],
	) => {
		const families = new Map([
			['roboto', { ...familyRecord, classifications }],
		]);
		return buildRecord(
			'roboto',
			versions,
			{ ...registry, families },
			12,
			0,
			'preview',
		).then((row) => row.record);
	};

	// An unavailable upstream should not lose the entire search projection.
	server.use(
		http.get(
			'https://api.fontsource.org/v1/packages/roboto/static/6.0.0',
			() =>
				new Response(null, { status: 502, headers: { 'Retry-After': '0' } }),
			{ once: true },
		),
	);
	const staticOnly = await project({ static: '6.0.0' }, ['slab-serif']);
	const variableOnly = await project({ variable: '6.0.1' }, []);
	const both = await project({ static: '6.0.0', variable: '6.0.1' }, [
		'sans-serif',
	]);
	expect({
		staticOnly,
		variableOnly,
		both,
	}).toMatchSnapshot();
	// A valid artifact for a different version cannot authorize a search refresh.
	await expect(project({ variable: '6.0.2' }, [])).rejects.toThrow(
		'Unverified package output roboto/variable@6.0.2',
	);
});
