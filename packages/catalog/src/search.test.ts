import type { Family } from '@fontsource-utils/formats/family';
import { describePackage } from '@fontsource-utils/formats/package-metadata';
import type { PublishedPackages } from '@fontsource-utils/formats/published-packages';
import { packageView } from '@fontsource-utils/registry/prepared-output';
import {
	mockPreparedRegistry,
	recursiveFixture,
	serveLocalArtifacts,
	setupRegistryR2,
} from '@fontsource-utils/registry/testing';
import { temporaryDirectory } from '@fontsource-utils/testing/files';
import { http, server } from '@fontsource-utils/testing/http';
import { expect, it } from 'vitest';

import { legacyCatalogSchema, projectPublishedRecord } from './search.ts';

setupRegistryR2();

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
	axes: {},
	legacy: {
		roboto: {
			...roboto,
			id: 'roboto',
			type: 'google' as const,
			variable: { wght: { min: '100', max: '900', default: '400', step: '1' } },
			license: { type: 'OFL', url: '', attribution: '' },
			version: 'v1',
			source: 'google',
			unicodeRange: {},
		},
	},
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

const legacy = { static: '5.2.0' };

it('adds registry facets and curated tags without changing V5 fields', async () => {
	const { record } = await projectPublishedRecord(
		'roboto',
		legacy,
		registry,
		123,
		7,
	);

	expect(record).toEqual({
		...roboto,
		objectID: 'roboto',
		variable: false,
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
		return projectPublishedRecord(
			'roboto',
			legacy,
			{ ...registry, languages, families },
			0,
			0,
		).then((row) => row.record);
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
	expect(curated.preview).toEqual({ sampleText: { short: 'Aa' } });
});

it('keeps verified V5 families that are missing from the registry', async () => {
	const { record } = await projectPublishedRecord(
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
	expect(legacyCatalogSchema.parse({ roboto: complete })).toEqual({
		roboto: complete,
	});
	expect(legacyCatalogSchema.safeParse({ wrong: complete }).success).toBe(
		false,
	);
});

it('projects published package outputs with frozen defaults and current registry facets', async () => {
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
	const { record: mixed, catalogEntry } = await projectPublishedRecord(
		'roboto',
		{ static: '5.2.0', variable: '6.0.1' },
		registry,
		12,
		0,
	);
	expect(await catalogEntry()).toMatchObject({
		family: 'Roboto',
		variableFamily: 'Build-time family',
		variable: { wght: { min: '300', max: '700', default: '400', step: '1' } },
	});
	expect({
		staticOnly,
		variableOnly,
		both,
		mixed,
	}).toMatchSnapshot();
	// A valid artifact for a different version cannot authorize a search refresh.
	await expect(project({ variable: '6.0.2' }, [])).rejects.toThrow(
		'Unverified package output roboto/variable@6.0.2',
	);
});

it('projects the pinned package rather than a newer discovery name or license', async () => {
	const root = await temporaryDirectory('published');
	const [output] = await mockPreparedRegistry(root, recursiveFixture());
	const { id, kind, manifest, artifact } = output;
	const metadata = describePackage(output.metadata, manifest);
	const version = '6.0.0';
	let pin = packageView(metadata, manifest, artifact).hash;
	serveLocalArtifacts(root);
	server.use(
		http.get(
			`https://registry.npmjs.org/@fontsource/recursive/${version}`,
			() =>
				Response.json({
					name: '@fontsource/recursive',
					version,
					fontsource: pin,
				}),
		),
		http.get(
			`https://api.fontsource.org/v1/packages/${id}/${kind}/${version}`,
			() => Response.json({ id, kind, version, manifest, metadata }),
		),
	);
	const project = (stage = false) =>
		projectPublishedRecord(
			id,
			{ static: version },
			{ ...registry, families: new Map([[id, familyRecord]]) },
			0,
			0,
			stage,
		);
	const row = await project();
	expect(row.record.family).toBe('Roboto');
	expect(await row.catalogEntry()).toMatchObject({
		id,
		family: 'Recursive',
		license: { type: output.metadata.license.id },
		npmVersion: version,
		unicodeRange: { latin: 'U+0030-0039' },
	});

	const url = `https://api.fontsource.org/v1/packages/${id}/${kind}/${version}`;
	// A delay beyond the retry budget forces the staged read to use the npm pin.
	server.use(
		http.get(
			url,
			() =>
				new Response(null, {
					status: 502,
					headers: {
						'Retry-After': '120',
						'X-Fontsource-Package-Error': 'unavailable',
					},
				}),
		),
	);
	await expect(project()).rejects.toMatchObject({ status: 502 });
	server.use(
		http.get(
			url,
			() =>
				new Response(null, {
					status: 502,
					headers: { 'X-Fontsource-Package-Error': 'invalid' },
				}),
			{ once: true },
		),
	);
	await expect(project(true)).rejects.toMatchObject({ status: 502 });
	const recovered = await project(true);
	expect(recovered.record).toEqual(row.record);
	expect(await recovered.catalogEntry()).toEqual(await row.catalogEntry());

	pin = 'invalid';
	await expect(project(true)).rejects.toThrow(/fontsource/);

	server.use(
		http.get(url, () =>
			Response.json({
				id,
				kind,
				version: '6.0.1',
				manifest,
				metadata,
			}),
		),
	);
	await expect(project(true)).rejects.toThrow('Unverified package output');
});
