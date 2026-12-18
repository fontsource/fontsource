import { expect, it, vi } from 'vitest';

import type { Family } from './families/schema.ts';
import type { PublishedPackages } from './formats/published-packages.ts';
import { legacyCatalogSchema, projectPublishedRecord } from './search.ts';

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
	});
});

it('selects one sampled language without changing refinement membership', async () => {
	const languages = {
		ain_Jpan: { script: 'Jpan', sampleText: { short: 'Z' } },
		ja_Jpan: { script: 'Jpan', sampleText: { short: '日本語' } },
	};
	const project = (overrides: Partial<Family> = {}) => {
		const family = {
			...familyRecord,
			primaryScript: 'Jpan',
			languages: ['ain_Jpan', 'ja_Jpan'],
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
		languageIds: ['ain_Jpan', 'ja_Jpan'],
	});

	const preferred = await project({ primaryLanguage: 'ain_Jpan' });
	expect(preferred.preview?.primaryLanguage).toBe('ain_Jpan');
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
	});
});

it('validates legacy API fields without adding them to search records', () => {
	const entry = {
		...roboto,
		id: 'roboto',
		type: 'google',
		variable: false,
		source: 'google',
		version: 'v1',
		unicodeRange: {},
	};
	expect(legacyCatalogSchema.safeParse({ roboto: entry }).success).toBe(false);
	const complete = {
		...entry,
		license: { type: 'OFL', url: '', attribution: '' },
	};
	expect(legacyCatalogSchema.parse({ roboto: complete })).toEqual({ roboto });
	expect(legacyCatalogSchema.safeParse({ wrong: complete }).success).toBe(
		false,
	);
});

it('projects published package outputs with frozen defaults and current registry facets', async () => {
	const fetchMock = vi
		.spyOn(globalThis, 'fetch')
		.mockImplementation(async (input) => {
			const variable = new Request(input).url.includes('/variable/');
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
							unicodeRange: '',
							sources: [{ filename: 'roboto-example.woff2', format: 'woff2' }],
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
		const mixedStatic = await project({ static: '6.0.0', variable: '5.2.1' }, [
			'sans-serif',
		]);
		expect({
			staticOnly,
			variableOnly,
			both,
			mixed,
			mixedStatic,
		}).toMatchSnapshot();
		// A valid artifact for a different version cannot authorize a search refresh.
		await expect(project({ variable: '6.0.2' }, [])).rejects.toThrow(
			'Unverified package output roboto/variable@6.0.2',
		);
	} finally {
		fetchMock.mockRestore();
	}
});
