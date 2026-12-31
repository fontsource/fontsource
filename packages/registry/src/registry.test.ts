import { execFileSync } from 'node:child_process';
import {
	appendFile,
	cp,
	readdir,
	readFile,
	rm,
	writeFile,
} from 'node:fs/promises';
import { join, relative } from 'node:path';

import { loadAxisFixture } from '@fontsource-utils/font-fixtures';
import {
	familyIconsSchema,
	familySchema,
	sourceFamilySchema,
	taxonomySchema,
	upstreamsSchema,
} from '@fontsource-utils/formats/family';
import {
	assertGitPathClean,
	openGitSnapshot,
	runGitText,
} from '@fontsource-utils/git';
import { createLanguageMatcher } from '@fontsource-utils/providers/languages';
import {
	temporaryDirectory,
	writeFixture,
} from '@fontsource-utils/testing/files';
import { commitAll, createGitRepository } from '@fontsource-utils/testing/git';
import { describe, expect, it } from 'vitest';

import { checkFontFiles } from './check-font-files.ts';
import { listFamilyKeys, registryData } from './data.ts';
import { validateRegistry } from './families/validator.ts';
import {
	copyFont,
	createFontFilesRepository,
	createGoogleRepository,
	createUpstreams,
} from './fixtures/upstreams.ts';
import { applyFamilyOverrides, generateRegistry } from './generate.ts';
import { generateFontFiles } from './providers/font-files.ts';
import { generateGoogle } from './providers/google.ts';
import {
	auditRfn,
	auditSubmission,
	readGrants,
	readRfnRecords,
} from './rfn.ts';
import {
	canonicalJson,
	compareStrings,
	readJson,
	sha256,
	writeJson,
} from './shared.ts';

const RECURSIVE_DISTRIBUTION = {
	static: [300, 400, 500, 600, 700, 800, 900, 1000].map((weight) => ({
		weight,
		style: 'normal',
	})),
	variable: ['CASL', 'CRSV', 'full', 'MONO', 'slnt', 'standard', 'wght'].map(
		(axisKey) => ({ axisKey, style: 'normal' }),
	),
	characters: {
		defaultSubset: 'latin',
		subsets: [{ id: 'latin', definition: 'latin' }],
	},
} as const;

const matchLanguages = createLanguageMatcher({
	en_Latn: { requiredCodepoints: [65, 66, 67] },
	zz_Latn: { requiredCodepoints: [0x10ffff] },
});

const treeHashes = async (root: string): Promise<Record<string, string>> => {
	const entries = await readdir(root, { recursive: true, withFileTypes: true });
	const hashes = await Promise.all(
		entries
			.filter((entry) => !entry.isDirectory())
			.map(async (entry) => {
				const path = join(entry.parentPath, entry.name);
				return [relative(root, path), sha256(await readFile(path))] as const;
			}),
	);
	return Object.fromEntries(
		hashes.toSorted(([left], [right]) => compareStrings(left, right)),
	);
};

const seedRegistryRequirements = (root: string) =>
	writeJson(join(root, 'family-overrides.json'), {
		abel: { previewSubset: 'symbols2' },
		example: { languages: [], sampleText: { short: 'ABC' } },
		'recursive-sans': {
			homepage: 'https://recursive.design/',
			donation: {
				repository: 'https://github.com/arrowtype/recursive',
				name: 'Arrow Type',
				url: 'https://github.com/sponsors/arrowtype',
			},
		},
	});

describe('Reserved Font Names', () => {
	const grant = `holder = "Example Foundry"
granted = "2026-06-01"
reservedNames = ["Example"]
families = ["fontsource/example"]
`;
	const approved = `status = "approved"\n${grant}`;
	const pending = `status = "pending"
sent = "2026-05-15"
families = ["fontsource/example"]
`;
	const file = 'rfn/RFN-0042.toml';
	const notice =
		'Copyright 2026 Example Foundry, with Reserved Font Name "Example".';

	it('adds and removes RFN provenance on agreement-only syncs', async () => {
		const upstreams = await createUpstreams();
		const { fontFiles } = upstreams;
		const { repository } = fontFiles;
		await writeFixture(repository, 'sources/example/license.txt', notice);
		fontFiles.revision = commitAll(repository, 'reserve name');
		const root = await temporaryDirectory('registry');
		await seedRegistryRequirements(root);
		await generateRegistry({ ...upstreams, root });
		const key = 'fontsource/example';
		const result = () => readJson(join(root, 'families', key, 'family.json'));
		await writeFixture(repository, file, pending);
		const requested = commitAll(repository, 'request permission');
		await checkFontFiles(repository, { write: true }, root);
		expect(await result()).not.toHaveProperty('provenance.rfn');
		expect(readRfnRecords(repository, requested).get('RFN-0042')).toEqual({
			status: 'pending',
			sent: '2026-05-15',
			families: [key],
		});
		await writeFixture(repository, file, approved);
		const revision = commitAll(repository, 'record permission');
		await checkFontFiles(repository, { write: true }, root);
		expect(await result()).toMatchObject({
			provenance: {
				revision: fontFiles.revision,
				rfn: { agreement: 'RFN-0042' },
			},
		});
		const grants = readGrants(repository, revision);
		expect(await auditRfn(root, grants, [key])).toEqual([
			{ key, status: 'recorded', grants: ['RFN-0042'] },
		]);

		await writeFixture(repository, file, pending);
		commitAll(repository, 'withdraw permission');
		await checkFontFiles(repository, { write: true }, root);
		expect(await result()).not.toHaveProperty('provenance.rfn');
	}, 30_000);

	it('separates inherited names, uncertain notices and matches before outreach', async () => {
		const { repository } = await createFontFilesRepository();
		const path = 'sources/example/license.txt';
		for (const [license, status] of [
			[notice.replace('"Example"', "'Other'"), 'name-mismatch'],
			[notice.replace('"Example"', '"Exam"'), 'name-mismatch'],
			[notice.replace('"Example"', '"Example Sans"'), 'review-name'],
			[notice.replace('"Example"', ''), 'review-name'],
			[notice.replace('"Example"', 'Example and Sons'), 'review-name'],
			[`${notice}\n© 2025 Beta`, 'review-holder'],
			[`Copyright 2010 Other Foundry.\n${notice}`, 'review-holder'],
			[
				notice.replace('Example Foundry', 'The Example Project Authors'),
				'review-holder',
			],
			[
				'This Font Software is licensed under the SIL Open Font License.',
				'no-signal',
			],
		]) {
			await writeFixture(repository, path, license);
			expect(
				(await auditSubmission(repository, new Map(), 'example')).status,
			).toBe(status);
		}
		const metadata = join(repository, 'sources/example/metadata.json');
		await writeFixture(
			repository,
			'sources/example/metadata.json',
			(await readFile(metadata, 'utf8')).replace('"Example"', '"Example One"'),
		);
		await writeFixture(
			repository,
			path,
			notice.replace('Name "Example"', 'Names “Other” and “Example”'),
		);
		expect(
			await auditSubmission(repository, new Map(), 'example'),
		).toMatchObject({
			status: 'candidate',
			matchedNames: ['Example'],
		});
	});

	it('pins license terms at approval, not at request time or a later edit', async () => {
		const { repository } = await createFontFilesRepository();
		await writeFixture(repository, file, 'status = "pending');
		commitAll(repository, 'malformed request');
		await writeFixture(repository, file, pending);
		commitAll(repository, 'request permission');
		await writeFixture(
			repository,
			file,
			approved.replace('fontsource/example', 'invalid/key/extra'),
		);
		commitAll(repository, 'invalid family key');
		runGitText(repository, ['switch', '-qc', 'terms']);
		await writeFixture(repository, 'sources/example/license.txt', notice);
		commitAll(repository, 'new license text');
		runGitText(repository, ['switch', '-q', '-']);
		runGitText(repository, ['merge', '--no-ff', '--no-commit', 'terms']);
		await writeFixture(repository, file, approved);
		const audit = (revision: string) =>
			auditSubmission(repository, readGrants(repository, revision), 'example');
		const revision = commitAll(repository, 'approve current terms');
		expect((await audit(revision)).status).toBe('recorded');
		await writeFixture(
			repository,
			'sources/example/license.txt',
			`${notice}\nAdditional terms apply.`,
		);
		await writeFixture(repository, file, `${approved}# review note\n`);
		const edited = commitAll(repository, 'change terms and annotate approval');
		expect((await audit(edited)).status).toBe('recheck');
	});

	it.each([
		grant,
		...['draft', 'review', 'closed', 'declined', 'merged'].map(
			(status) => `status = "${status}"\nfamilies = ["fontsource/example"]`,
		),
		'status = "merged"\ninto = "RFN-0043"',
		`${approved}sent = "2026-06-02"`,
		`${pending}aliases = ["RFN-0000"]`,
		`${pending}aliases = ["RFN-0042"]`,
		`${pending}aliases = ["RFN-0043", "RFN-0043"]`,
		`status = "pending"\n${grant}`,
		pending.replace('pending', 'approved'),
		pending.replace('pending', 'unknown'),
		pending.replace('2026-05-15', '2026-02-30'),
		pending.replace('fontsource/example', 'bad/key/extra'),
	])('rejects invalid RFN record %#', async (record) => {
		const repository = await createGitRepository('rfn');
		await writeFixture(repository, file, record);
		const revision = commitAll(repository, 'invalid record');
		expect(() => readGrants(repository, revision)).toThrow(file);
	});

	it('matches each holder and reserved name only within its approved scope', async () => {
		const { repository } = await createFontFilesRepository();
		const license = 'sources/example/license.txt';
		const scoped = `status = "approved"
granted = "2026-06-01"
[[scopes]]
holder = "Example Foundry"
reservedNames = ["Example"]
families = ["fontsource/example"]
[[scopes]]
holder = "Second Foundry"
reservedNames = ["Other"]
families = ["google/other"]`;
		await writeFixture(repository, file, scoped);
		await writeFixture(
			repository,
			license,
			notice.replace('"Example"', "'Example'"),
		);
		const revision = commitAll(repository, 'approve two scopes');
		const grants = readGrants(repository, revision);
		expect(
			readRfnRecords(repository, revision).get('RFN-0042')?.families,
		).toEqual(['fontsource/example', 'google/other']);
		expect((await auditSubmission(repository, grants, 'example')).status).toBe(
			'recorded',
		);
		expect(grants.get('google/other')).toMatchObject([
			{
				holder: 'Second Foundry',
				reservedNames: ['Other'],
				agreement: 'RFN-0042',
			},
		]);
		await writeFixture(
			repository,
			file,
			scoped.replace('google/other', 'fontsource/example'),
		);
		const invalid = commitAll(repository, 'duplicate scope');
		expect(() => readGrants(repository, invalid)).toThrow(file);
	});

	it.each([
		['www.example.org mail@example.org', 'recorded'],
		['© Second Foundry', 'recheck'],
	])('checks parenthesized byline details: %s', async (details, status) => {
		const { repository } = await createFontFilesRepository();
		await writeFixture(repository, file, approved);
		const text = notice.replace(
			'Example Foundry',
			`by Example Foundry (${details})`,
		);
		await writeFixture(repository, 'sources/example/license.txt', text);
		const revision = commitAll(repository, 'record permission');
		const entries = readGrants(repository, revision);
		expect((await auditSubmission(repository, entries, 'example')).status).toBe(
			status,
		);
	});

	it('flags changed terms, holders and reserved names but ignores copyright years and wrapping', async () => {
		const { repository } = await createFontFilesRepository();
		await writeFixture(repository, 'sources/example/license.txt', notice);
		await writeFixture(repository, file, approved);
		const grants = readGrants(
			repository,
			commitAll(repository, 'record permission'),
		);
		await writeFixture(
			repository,
			'sources/example/license.txt',
			notice.replace('2026 ', '2027\n'),
		);
		expect(await auditSubmission(repository, grants, 'example')).toMatchObject({
			status: 'recorded',
		});
		for (const changed of [
			`${notice}\nCopyright 2027 Other Foundry.`,
			`${notice}\nAdditional terms apply.`,
			notice.replace('Example Foundry', 'Other Foundry'),
			notice.replace('"Example"', '"Other"'),
		]) {
			await writeFixture(repository, 'sources/example/license.txt', changed);
			expect(
				await auditSubmission(repository, grants, 'example'),
			).toMatchObject({ status: 'recheck' });
		}
	});

	it('reserves aliases without creating extra requests or permissions', async () => {
		const repository = await createGitRepository('rfn');
		const request = 'status = "pending"\nfamilies = ["fontsource/example"]';
		await writeFixture(repository, file, `${request}\naliases = ["RFN-0043"]`);
		const revision = commitAll(repository, 'group requests');
		const records = readRfnRecords(repository, revision);
		expect(records.size).toBe(1);
		expect(records.get('RFN-0042')).toEqual({
			status: 'pending',
			families: ['fontsource/example'],
			aliases: ['RFN-0043'],
		});
		expect(readGrants(repository, revision).size).toBe(0);

		await writeFixture(
			repository,
			'rfn/RFN-0044.toml',
			`${approved}aliases = ["RFN-0043"]`,
		);
		const duplicate = commitAll(repository, 'reuse alias');
		expect(() => readGrants(repository, duplicate)).toThrow('RFN-0043');
		await writeFixture(repository, 'rfn/RFN-0044.toml', approved);
		await writeFixture(repository, 'rfn/RFN-0043.toml', request);
		const collision = commitAll(repository, 'reuse alias as primary ID');
		expect(() => readGrants(repository, collision)).toThrow('RFN-0043');
	});

	it('rejects holder filenames and invalid family keys in committed grants', async () => {
		const repository = await createGitRepository('rfn');
		await writeFixture(repository, 'rfn/foundry.toml', grant);
		const old = commitAll(repository, 'holder filename');
		expect(() => readGrants(repository, old)).toThrow('Unexpected RFN file');
		await rm(join(repository, 'rfn/foundry.toml'));
		await writeFixture(
			repository,
			file,
			approved.replace('fontsource/example', 'fontsource/example/'),
		);
		const invalid = commitAll(repository, 'invalid key');
		expect(() => readGrants(repository, invalid)).toThrow('Invalid RFN record');
	});
});

describe('registry ingestion', () => {
	it('identifies the upstream revision and path for invalid Google metadata', async () => {
		const google = await createGoogleRepository();
		const path = 'ofl/abel/METADATA.pb';
		const metadata = await readFile(join(google.repository, path), 'utf8');
		await writeFixture(
			google.repository,
			path,
			metadata.replace('license: "OFL"\n', ''),
		);
		const revision = commitAll(google.repository, 'remove required license');
		const registry = await temporaryDirectory('invalid-google-metadata');
		const taxonomy = taxonomySchema.parse(
			await readJson(join(registryData, 'taxonomy.json')),
		);

		await expect(
			generateGoogle(
				openGitSnapshot(google.repository, revision),
				registry,
				new Set(),
				taxonomy,
				new Set(),
			),
		).rejects.toMatchObject({
			message: `Failed to parse google/fonts@${revision}:${path}`,
			cause: { message: expect.stringContaining('license') },
		});
	});

	it('records only Google axis defaults that differ from the source', async () => {
		const { repository } = await createGoogleRepository();
		const registry = await temporaryDirectory('google-axis-defaults');
		await writeFixture(
			repository,
			'axisregistry/Lib/axisregistry/data/optical_size.textproto',
			'tag: "opsz" display_name: "Optical Size" min_value: 1 default_value: 14 max_value: 1200 precision: -1 description: "Size"',
		);
		const font = loadAxisFixture('opsz', 8, 20);
		await writeFixture(repository, 'ofl/recursive/Recursive.ttf', font);
		await writeFixture(repository, 'ofl/stalesans/StaleSans-Regular.ttf', font);
		const metadata = join(repository, 'ofl/stalesans/METADATA.pb');
		await appendFile(
			metadata,
			'registry_default_overrides { key: "opsz" value: 16 }\n' +
				'registry_default_overrides { key: "CRSV" value: 0 }\n',
		);

		await generateGoogle(
			openGitSnapshot(repository, commitAll(repository, 'add axis defaults')),
			registry,
			new Set(),
			taxonomySchema.parse(await readJson(join(registryData, 'taxonomy.json'))),
			new Set(['latin']),
		);
		const distribution = (id: string) =>
			readJson(join(registry, 'families/google', id, 'distribution.json'));
		expect(await distribution('recursive-sans')).toHaveProperty(
			'axisDefaults',
			{ opsz: 14 },
		);
		expect(await distribution('stale-sans')).toHaveProperty('axisDefaults', {
			opsz: 16,
			CRSV: 0,
		});
	});

	it('follows removed and restored source capabilities, including the default subset and slicing', async () => {
		const google = await createGoogleRepository();
		const registry = await temporaryDirectory('axis-drift');
		const taxonomy = taxonomySchema.parse(
			await readJson(join(registryData, 'taxonomy.json')),
		);
		const definitions = new Set(['latin', 'japanese', 'japanese-web']);
		const sync = (revision: string) =>
			generateGoogle(
				openGitSnapshot(google.repository, revision),
				registry,
				new Set(),
				taxonomy,
				definitions,
			);
		await sync(google.revision);
		const family = join(registry, 'families/google/recursive-sans');
		await writeFile(
			join(family, 'distribution.json'),
			canonicalJson({ ...RECURSIVE_DISTRIBUTION, omitExtra: ['variable'] }),
		);
		const path = 'ofl/recursive/Recursive.ttf';
		const metadata = join(google.repository, 'ofl/recursive/METADATA.pb');
		const original = await readFile(metadata, 'utf8');
		await copyFont(google.repository, 'abel-latin-400-normal.ttf', path);
		await writeFile(
			metadata,
			original.replace('subsets: "latin"', 'subsets: "japanese"'),
		);
		const dropped = commitAll(
			google.repository,
			'replace variable font and repertoire',
		);
		await sync(dropped);
		expect(await readJson(join(family, 'family.json'))).toMatchObject({
			provenance: { revision: google.revision },
		});
		await writeFile(
			join(family, 'distribution.json'),
			canonicalJson({ ...RECURSIVE_DISTRIBUTION, omitExtra: ['static'] }),
		);
		await sync(dropped);
		expect(await readJson(join(family, 'family.json'))).toMatchObject({
			provenance: { revision: dropped },
		});
		expect(await readJson(join(family, 'distribution.json'))).toEqual({
			static: [{ weight: 400, style: 'normal' }],
			omitExtra: ['static'],
			characters: {
				defaultSubset: 'japanese',
				subsets: [{ id: 'japanese', definition: 'japanese' }],
				slicing: { subset: 'japanese', definition: 'japanese-web' },
			},
		});
		definitions.delete('japanese-web');
		await expect(sync(dropped)).rejects.toThrow(
			'recursive-sans: missing subset definition for japanese',
		);
		definitions.add('recursive-sans-emoji');
		definitions.add('recursive-sans-emoji-web');
		await writeFile(
			metadata,
			original.replace('subsets: "latin"', 'subsets: "emoji"'),
		);
		await sync(commitAll(google.repository, 'declare only emoji'));
		expect(await readJson(join(family, 'distribution.json'))).toMatchObject({
			characters: 'all',
		});
		await copyFont(google.repository, 'recursive-latin-full-normal.ttf', path);
		await writeFile(metadata, original);
		await sync(commitAll(google.repository, 'restore variable font and Latin'));
		expect(await readJson(join(family, 'distribution.json'))).toEqual({
			...RECURSIVE_DISTRIBUTION,
			omitExtra: ['static'],
		});
	}, 30_000);

	it('archives only committed registry data', async () => {
		const repository = await createGitRepository('committed-registry');
		await writeFixture(repository, 'registry/data/upstreams.json', '{}\n');
		commitAll(repository, 'registry snapshot');
		expect(() => assertGitPathClean(repository, 'registry/data')).not.toThrow();

		await writeFixture(repository, 'registry/data/untracked.json', '{}\n');
		expect(() => assertGitPathClean(repository, 'registry/data')).toThrow(
			'must match HEAD',
		);
	});

	it('rejects shallow repositories that cannot prove source history', async () => {
		const source = await createGitRepository('source-history');
		await writeFixture(source, 'family/METADATA.pb', 'name: "Example"\n');
		const revision = commitAll(source, 'source history');
		const shallow = await temporaryDirectory('shallow-repository');
		execFileSync('git', [
			'clone',
			'-q',
			'--depth=1',
			`file://${source}`,
			shallow,
		]);

		expect(() => openGitSnapshot(shallow, revision)).toThrow(
			'complete Git history',
		);
	});

	it('rejects public family IDs shared by multiple providers', async () => {
		const registry = await temporaryDirectory('duplicate-family-id');
		await writeFixture(
			registry,
			'upstreams.json',
			canonicalJson(
				upstreamsSchema.parse({
					googleFonts: {
						repository: 'google/fonts',
						revision: '1'.repeat(40),
					},
					googleIcons: {
						repository: 'google/material-design-icons',
						revision: '4'.repeat(40),
					},
					namFiles: {
						repository: 'googlefonts/nam-files',
						revision: '2'.repeat(40),
					},
					fontFiles: {
						repository: 'fontsource/font-files',
						revision: '3'.repeat(40),
					},
				}),
			),
		);
		for (const provider of ['fontsource', 'google']) {
			await writeFixture(
				registry,
				`families/${provider}/abel/family.json`,
				'{}\n',
			);
		}

		await expect(validateRegistry(registry)).rejects.toThrow(
			'Duplicate registry family ID abel',
		);
	});

	it('ingests a Fontsource source family', async () => {
		const source = await createFontFilesRepository();
		const registry = await temporaryDirectory('font-files-registry');
		await writeFixture(
			source.repository,
			'sources/example/description.en-US.md',
			'Revised catalog copy.\n',
		);
		const snapshot = openGitSnapshot(
			source.repository,
			commitAll(source.repository, 'edit description only'),
		);

		await expect(
			generateFontFiles(
				snapshot,
				registry,
				new Set(),
				matchLanguages,
				new Set(),
			),
		).resolves.toEqual(['example', 'symbols']);
		for (const id of ['example', 'symbols']) {
			expect(
				await readJson(
					join(registry, 'families/fontsource', id, 'distribution.json'),
				),
			).toEqual({
				characters: 'all',
				static: [{ weight: 400, style: 'normal' }],
			});
		}
		const curatedPath = 'families/fontsource/example/distribution.json';
		const curated = {
			static: [{ weight: 400, style: 'normal' }],
			characters: {
				defaultSubset: 'latin',
				subsets: [{ id: 'latin', definition: 'latin' }],
			},
		};
		await writeFixture(registry, curatedPath, canonicalJson(curated));
		await generateFontFiles(
			snapshot,
			registry,
			new Set(['example', 'symbols']),
			matchLanguages,
			new Set(),
		);
		expect(await readJson(join(registry, curatedPath))).toEqual(curated);
		expect(
			await readJson(join(registry, 'families/fontsource/example/family.json')),
		).toMatchObject({
			status: 'active',
			classifications: ['display', 'sans-serif'],
			tags: ['theme/stencil'],
			languages: ['en_Latn', 'zz_Latn'],
			primaryLanguage: 'zz_Latn',
			provenance: {
				type: 'github',
				repository: 'fontsource/font-files',
				revision: source.revision,
				directory: 'sources/example',
			},
			sources: [
				{
					path: 'sources/example/files/Example-Regular.ttf',
					variant: { weight: 400, style: 'normal' },
					inspection: { weight: 400 },
				},
			],
		});
		expect(
			await readFile(
				join(registry, 'families/fontsource/example/description.en-US.md'),
				'utf8',
			),
		).toBe('Revised catalog copy.\n');
		const symbols = await readJson(
			join(registry, 'families/fontsource/symbols/family.json'),
		);
		expect(symbols).toMatchObject({ languages: [], primaryScript: 'Latn' });
		expect(symbols).not.toHaveProperty('primaryLanguage');
		expect(
			await readJson(join(registry, 'families/fontsource/symbols/icons.json')),
		).toMatchObject({
			inputModes: ['codepoint', 'name-ligature'],
			icons: [{ name: 'a', codepoint: 97 }],
			source: { path: 'sources/symbols/icons.codepoints' },
		});
	});

	it('retains a family only while competing sources cannot be resolved', async () => {
		const source = await createFontFilesRepository();
		const registry = await temporaryDirectory('font-files-drift');
		const sync = (revision: string, ids: string[]) =>
			generateFontFiles(
				openGitSnapshot(source.repository, revision),
				registry,
				new Set(ids),
				matchLanguages,
				new Set(),
			);
		const ids = await sync(source.revision, []);
		const output = join(registry, 'families/fontsource/example');
		const directory = join(source.repository, 'sources/example');
		const metadataPath = join(directory, 'metadata.json');
		const metadata = sourceFamilySchema.parse(await readJson(metadataPath));
		for (const name of ['Bold', 'OtherBold']) {
			const path = `files/${name}.ttf`;
			await copyFont(directory, 'abel-latin-400-normal.ttf', path);
			metadata.sourceFiles.push({
				path,
				variant: { weight: 700, style: 'normal' },
			});
		}
		await writeFile(metadataPath, canonicalJson(metadata));
		const accepted = await treeHashes(output);
		await sync(commitAll(source.repository, 'add competing bold sources'), ids);
		expect(await treeHashes(output)).toEqual(accepted);
		metadata.sourceFiles.pop();
		await rm(join(directory, 'files/OtherBold.ttf'));
		await writeFile(metadataPath, canonicalJson(metadata));
		await sync(commitAll(source.repository, 'remove duplicate bold'), ids);
		expect(await readJson(join(output, 'distribution.json'))).toEqual({
			characters: 'all',
			static: [
				{ weight: 400, style: 'normal' },
				{ weight: 700, style: 'normal' },
			],
		});

		metadata.sourceFiles.pop();
		await rm(join(directory, 'files/Bold.ttf'));
		await writeFile(metadataPath, canonicalJson(metadata));
		await sync(commitAll(source.repository, 'remove bold'), ids);
		expect(await readJson(join(output, 'distribution.json'))).toEqual({
			characters: 'all',
			static: [{ weight: 400, style: 'normal' }],
		});
	}, 30_000);

	it('keeps donation edits out of package dates and rejects a move to a fork', async () => {
		const source = await createFontFilesRepository();
		const root = await temporaryDirectory('family-donation');
		const path = join(source.repository, 'sources/example/metadata.json');
		const metadata = sourceFamilySchema.parse(await readJson(path));
		const repository = 'https://example.org/font';
		const donation = { name: 'Example', url: 'https://example.org/support' };
		const ingest = async (project: NonNullable<typeof metadata.project>) => {
			await writeJson(path, { ...metadata, project });
			const snapshot = openGitSnapshot(
				source.repository,
				commitAll(source.repository, 'update project'),
			);
			await generateFontFiles(
				snapshot,
				root,
				new Set(),
				matchLanguages,
				new Set(),
			);
			return familySchema.parse(
				await readJson(join(root, 'families/fontsource/example/family.json')),
			);
		};
		const original = await ingest({ repository });
		expect(original.provenance).not.toMatchObject({
			revision: source.revision,
		});
		const updated = await ingest({ repository, donation });
		expect(updated).toEqual({ ...original, project: { repository, donation } });
		expect(await ingest({ repository })).toEqual(original);
		await expect(
			ingest({ repository: 'https://example.org/fork', donation }),
		).rejects.toThrow('donation needs review');
	});

	it.each(['http://example.org/give', 'https://other.org@example.org/give'])(
		'rejects unsafe donation URL %s',
		(url) => {
			expect(
				sourceFamilySchema.shape.project.safeParse({
					repository: 'https://example.org/font',
					donation: { name: 'Example', url },
				}).success,
			).toBe(false);
		},
	);

	it('rejects non-HTTPS project homepages', () => {
		expect(
			sourceFamilySchema.shape.project.safeParse({
				repository: 'https://github.com/example/font',
				homepage: 'http://example.org/font',
			}).success,
		).toBe(false);
	});

	it('rejects packaged webfonts as sources', () => {
		expect(
			sourceFamilySchema.safeParse({
				id: 'example',
				family: 'Example',
				classifications: ['sans-serif'],
				license: { id: 'OFL-1.1', url: 'https://example.com/license' },
				sourceFiles: [{ path: 'files/Example.woff2' }],
			}).success,
		).toBe(false);
	});

	it('switches providers in both directions using the current distribution', async () => {
		const upstreams = await createUpstreams();
		const { google, fontFiles } = upstreams;
		const registry = await temporaryDirectory('registry-migration');
		await seedRegistryRequirements(registry);
		const generate = (revision: string) =>
			generateRegistry({
				...upstreams,
				google: { ...google, revision },
				root: registry,
			});
		await generate(google.revision);
		const output = join(registry, 'families/google/example');
		await cp(
			join(google.repository, 'ofl/abel'),
			join(google.repository, 'ofl/example'),
			{ recursive: true },
		);
		await writeFixture(
			google.repository,
			'ofl/example/METADATA.pb',
			(await readFile(join(google.repository, 'ofl/abel/METADATA.pb'), 'utf8'))
				.replaceAll('name: "Abel"', 'name: "Example"')
				.replace('weight: 400', 'weight: 700'),
		);
		// Abel needs its reviewed license even after withdrawal and return.
		await rm(join(google.repository, 'ofl/abel/OFL.txt'));
		const migrationRevision = commitAll(
			google.repository,
			'offer only bold for Example',
		);
		// An ambiguous takeover must also stay on hold during incremental sync.
		const community = join(registry, 'families/fontsource/example');
		const original = await treeHashes(community);
		for (const file of ['Regular', 'Duplicate']) {
			await copyFont(
				google.repository,
				'abel-latin-400-normal.ttf',
				`ofl/example/static/${file}.ttf`,
			);
		}
		await generate(commitAll(google.repository, 'ambiguous regular sources'));
		await rm(join(fontFiles.repository, 'sources/example'), {
			recursive: true,
		});
		commitAll(fontFiles.repository, 'withdraw community submission');
		await checkFontFiles(fontFiles.repository, { write: true }, registry);
		expect(await treeHashes(community)).toEqual(original);

		await generate(migrationRevision);
		const distribution = canonicalJson({
			static: [{ weight: 700, style: 'normal' }],
			characters: {
				defaultSubset: 'latin',
				subsets: [{ id: 'latin', definition: 'latin' }],
			},
		});
		expect(await listFamilyKeys(registry)).toContain('google/example');
		expect(await listFamilyKeys(registry)).not.toContain('fontsource/example');
		expect(await readFile(join(output, 'distribution.json'), 'utf8')).toBe(
			distribution,
		);
		expect(await readJson(join(output, 'family.json'))).toMatchObject({
			status: 'active',
			designer: 'MADType',
			provenance: {
				repository: 'google/fonts',
				directory: 'ofl/example',
				revision: migrationRevision,
			},
		});
		const hashes = await treeHashes(registry);

		const abel = await readJson(
			join(registry, 'families/google/abel/family.json'),
		);
		await rm(join(google.repository, 'ofl/abel'), { recursive: true });
		await rm(join(google.repository, 'ofl/example'), { recursive: true });
		const removed = commitAll(google.repository, 'withdraw Abel and Example');
		await generate(removed);
		// With no community source, preserve the active record byte for byte.
		expect(
			await readJson(join(registry, 'families/fontsource/abel/family.json')),
		).toEqual(abel);
		expect(await listFamilyKeys(registry)).not.toContain('google/example');
		expect(await readJson(join(community, 'family.json'))).toMatchObject({
			status: 'active',
			provenance: { repository: 'fontsource/font-files' },
		});
		expect(await readJson(join(community, 'distribution.json'))).toMatchObject({
			characters: { includeExtra: true, defaultSubset: 'latin' },
			static: [{ weight: 400, style: 'normal' }],
		});
		await generate(migrationRevision);
		expect(await treeHashes(registry)).toEqual(hashes);
	}, 45_000);

	it('regenerates deterministically, applies replacements, and retains missing families', async () => {
		const upstreams = await createUpstreams();
		const { google, googleIcons, nam, fontFiles } = upstreams;
		async function initialRegistry() {
			const root = await temporaryDirectory('registry');
			await seedRegistryRequirements(root);
			await generateRegistry({ ...upstreams, root });
			await writeJson(join(root, 'deprecations.json'), {
				abel: { replacements: ['recursive-sans'] },
			});
			return root;
		}

		const registry = await initialRegistry();
		expect(
			await readJson(join(registry, 'families/google/abel/family.json')),
		).not.toHaveProperty('previewSubset');
		await rm(join(google.repository, 'ofl/stalesans/OFL.txt'));
		const metadataPath = join(google.repository, 'ofl/stalesans/METADATA.pb');
		await writeFile(
			metadataPath,
			`${await readFile(metadataPath, 'utf8')}\nsubsets: "japanese"\n`,
		);
		// NAM can catch up to an existing declaration without a family revision.
		await writeFixture(
			nam.repository,
			'Lib/gfsubsets/data/symbols2_unique-glyphs.nam',
			'0x2500 BOX DRAWINGS LIGHT HORIZONTAL\n',
		);
		const updatedNam = commitAll(nam.repository, 'add symbols2 definition');
		const updatedRevision = commitAll(
			google.repository,
			'update stale sans subsets and license',
		);
		const updated = {
			...upstreams,
			google: { ...google, revision: updatedRevision },
			nam: { ...nam, revision: updatedNam },
		};
		const reports: string[] = [];
		await generateRegistry({
			...updated,
			root: registry,
			report: async (message) => {
				reports.push(message);
			},
		});
		expect(reports.join('')).toContain('New subset definitions: symbols2');
		const freshRegistry = await initialRegistry();
		await generateRegistry({ ...updated, root: freshRegistry });
		expect(await treeHashes(registry)).toEqual(await treeHashes(freshRegistry));
		const read = (path: string) => readJson(join(registry, path));
		const {
			provenance,
			sources: _sources,
			...abel
		} = familySchema.parse(await read('families/google/abel/family.json'));
		expect(provenance).toMatchObject({ revision: google.revision });
		expect(abel).toMatchSnapshot('replaced family');
		await expect(
			await readFile(join(registry, 'languages.json'), 'utf8'),
		).toMatchFileSnapshot('./__snapshots__/languages.json');
		expect(
			await read('families/google/recursive-sans/family.json'),
		).toMatchObject({
			classifications: ['display', 'sans-serif'],
			tags: ['sans/humanist'],
			project: {
				repository: 'https://github.com/arrowtype/recursive',
				revision: 'abc123',
				homepage: 'https://recursive.design/',
				donation: {
					name: 'Arrow Type',
					url: 'https://github.com/sponsors/arrowtype',
				},
			},
		});
		await expect(
			applyFamilyOverrides(
				registry,
				['google/recursive-sans'],
				{
					'recursive-sans': {
						donation: {
							repository: 'https://example.org/fork',
							name: 'Unrelated',
							url: 'https://example.org/support',
						},
					},
				},
				new Map(),
			),
		).rejects.toThrow('donation needs review');
		await applyFamilyOverrides(
			freshRegistry,
			['google/recursive-sans'],
			{},
			new Map(),
		);
		expect(
			await readJson(
				join(freshRegistry, 'families/google/recursive-sans/family.json'),
			),
		).not.toHaveProperty('project.donation');
		const overriddenFamily = await read(
			'families/fontsource/example/family.json',
		);
		expect(overriddenFamily).toMatchObject({
			status: 'active',
			languages: [],
			sampleText: { short: 'ABC' },
		});
		expect(overriddenFamily).not.toHaveProperty('primaryLanguage');
		expect(await read('subsets/latin.json')).toMatchObject({
			source: { revision: nam.revision },
		});
		expect(
			await read('families/google/recursive-sans/distribution.json'),
		).toEqual(RECURSIVE_DISTRIBUTION);
		expect({
			abel: await read('families/google/abel/distribution.json'),
			retained: await read('families/google/stale-sans/distribution.json'),
		}).toMatchSnapshot('distributions');
		expect(
			await readFile(
				join(registry, 'families/google/stale-sans/license.txt'),
				'utf8',
			),
		).toBe('License for stalesans\n');
		const missingFallbackRegistry = await temporaryDirectory(
			'missing-license-fallback',
		);
		await seedRegistryRequirements(missingFallbackRegistry);
		await expect(
			generateRegistry({
				...upstreams,
				google: updated.google,
				root: missingFallbackRegistry,
			}),
		).rejects.toThrow('stale-sans has no license file');

		expect(
			upstreamsSchema.parse(await readJson(join(registry, 'upstreams.json'))),
		).toMatchObject({
			googleFonts: { revision: updatedRevision },
			fontFiles: { revision: fontFiles.revision },
		});
		const familyKeys = await listFamilyKeys(registry);
		const icons = familyIconsSchema.parse(
			await read('families/google-icons/material-icons/icons.json'),
		);
		const material = familySchema.parse(
			await read('families/google-icons/material-icons/family.json'),
		);
		expect({
			families: familyKeys.filter((key) => key.startsWith('google-icons/')),
			classifications: material.classifications,
			tags: material.tags,
			languages: material.languages,
			license: material.license.id,
			sources: material.sources.map(({ path, variant }) => ({ path, variant })),
			inputModes: icons.inputModes,
			icons: icons.icons,
			categories: icons.categoriesSource?.path,
			codepoints: icons.source.path,
		}).toMatchSnapshot('icon catalog');
		const symbols = familySchema.parse(
			await read('families/google-icons/material-symbols-outlined/family.json'),
		);
		expect(symbols.sources).toMatchObject([
			{
				path: 'variablefont/MaterialSymbolsOutlined[FILL,GRAD,opsz,wght].ttf',
				inspection: {
					axes: expect.arrayContaining([
						expect.objectContaining({ tag: 'wght' }),
					]),
				},
			},
		]);
		const description = await readFile(
			join(registry, 'families/google/abel/description.en-US.md'),
			'utf8',
		);
		expect(description).not.toContain('javascript:');
		expect(description).not.toContain('alert(1)');
		expect(description).toContain('[safe](https://example.com/info)');

		await rm(join(google.repository, 'ofl/abel'), { recursive: true });
		const removedRevision = commitAll(google.repository, 'remove Abel');
		await rm(join(fontFiles.repository, 'sources/symbols'), {
			recursive: true,
		});
		const removedFontFilesRevision = commitAll(
			fontFiles.repository,
			'remove Symbols',
		);
		await rm(join(googleIcons.repository, 'font/MaterialIcons-Regular.ttf'));
		await rm(
			join(googleIcons.repository, 'font/MaterialIcons-Regular.codepoints'),
		);
		const removedGoogleIconsRevision = commitAll(
			googleIcons.repository,
			'remove Material Icons',
		);
		await generateRegistry({
			google: { ...google, revision: removedRevision },
			googleIcons: { ...googleIcons, revision: removedGoogleIconsRevision },
			nam: { ...nam, revision: updatedNam },
			fontFiles: { ...fontFiles, revision: removedFontFilesRevision },
			root: registry,
		});
		const metadata = await readJson(
			join(registry, 'families/fontsource/abel/family.json'),
		);
		expect(metadata).toMatchObject({
			status: 'deprecated',
			provenance: { revision: google.revision },
		});
		expect(
			await readJson(join(registry, 'families/fontsource/symbols/family.json')),
		).toMatchObject({
			status: 'deprecated',
			provenance: { revision: fontFiles.revision },
		});
		expect(
			await readJson(
				join(registry, 'families/google-icons/material-icons/family.json'),
			),
		).toMatchObject({
			status: 'deprecated',
			provenance: { revision: googleIcons.revision },
		});

		const staleMetadataPath = join(
			google.repository,
			'ofl/stalesans/METADATA.pb',
		);
		await writeFile(
			staleMetadataPath,
			(await readFile(staleMetadataPath, 'utf8')).replace(
				'license: "OFL"',
				'license: "APACHE2"',
			),
		);
		const changedLicenseRevision = commitAll(
			google.repository,
			'change Stale Sans license',
		);
		const changedLicenseRegistry = await temporaryDirectory(
			'changed-license-fallback',
		);
		await seedRegistryRequirements(changedLicenseRegistry);
		await generateRegistry({
			...upstreams,
			root: changedLicenseRegistry,
		});
		await expect(
			generateRegistry({
				google: { ...google, revision: changedLicenseRevision },
				googleIcons: { ...googleIcons, revision: removedGoogleIconsRevision },
				nam,
				fontFiles: { ...fontFiles, revision: removedFontFilesRevision },
				root: changedLicenseRegistry,
			}),
		).rejects.toThrow('stale-sans license changed from OFL-1.1 to Apache-2.0');

		const replacementPath = join(
			registry,
			'families/google/recursive-sans/family.json',
		);
		const replacement = familySchema.parse(await readJson(replacementPath));
		await writeFixture(
			registry,
			'families/google/recursive-sans/family.json',
			canonicalJson({
				...replacement,
				status: 'deprecated',
			}),
		);
		await expect(validateRegistry(registry)).rejects.toThrow(
			'Replacement target recursive-sans must be active',
		);
	}, 45_000);
});
