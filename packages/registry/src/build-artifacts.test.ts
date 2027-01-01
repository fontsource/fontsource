import { hash } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
	decodeDesktopFont,
	type FontAsset,
	withFontContext,
} from '@fontsource-utils/core';
import { inspectFont, summarizeFont } from '@fontsource-utils/core/inspection';
import {
	compileFamily,
	planFamily,
	planOutput,
	requiredDefinitions,
} from '@fontsource-utils/distribution';
import {
	fontBytes,
	fontTable,
	loadAxisFixture,
	loadFontFixture,
	loadStaticFontFixture,
	loadVariableFontFixture,
	subsetAdvance,
	svgDocumentRecords,
} from '@fontsource-utils/font-fixtures';
import { describePackage } from '@fontsource-utils/formats/package-metadata';
import {
	RegistryFamilyDetailSchema,
	RegistrySubsetSchema,
} from '@fontsource-utils/formats/views';
import { temporaryDirectory } from '@fontsource-utils/testing/files';
import { http, server } from '@fontsource-utils/testing/http';
import { beforeAll, expect, it } from 'vitest';

import * as identity from './artifacts/identity.ts';
import { preparedOutput } from './build/prepared-output.ts';
import { buildArtifacts, buildStats } from './build-artifacts.ts';
import { abelFixture } from './fixtures/abel.ts';
import {
	pinProcessorIdentities,
	serveAbel,
	writeBuildInputs,
} from './fixtures/prepared.ts';
import { packageMetadata } from './fixtures/publication.ts';
import {
	mockArtifactBucket,
	serveLiveCatalog,
	setupRegistryR2,
	skipR2Retries,
} from './fixtures/r2.ts';
import {
	recursiveFixture,
	slicedRecursiveFixture,
} from './fixtures/recursive.ts';
import { writeJson } from './shared.ts';

const { artifacts } = setupRegistryR2();
const api = 'https://api.fontsource.org/v1/registry';
const unavailable = () =>
	new Response(null, {
		status: 503,
		headers: { 'Retry-After': '120' },
	});

beforeAll(pinProcessorIdentities);

it('selects named definitions for new text families without v5 imports', () => {
	const family = {
		...packageMetadata,
		id: 'new-text',
		provider: 'fontsource',
		classifications: ['serif' as const],
		languages: ['si_Sinh', 'ml_Mlym', 'yo_Latn_BJ', 'ff_Adlm'],
	};
	expect(requiredDefinitions(family)).toEqual(
		new Set(['sinhala', 'malayalam', 'latin', 'adlam']),
	);
	expect([
		...requiredDefinitions({
			...family,
			languages: ['ja_Jpan', 'ko_Kore', 'zh_Hans'],
		}),
	]).toEqual(['korean']);
	expect(
		requiredDefinitions({ ...family, provider: 'google-icons' }).size,
	).toBe(0);
});

it.each([
	['noto-color-emoji', 'emoji', false],
	['other-artwork', 'latin', true],
] as const)(
	'separates complete SVG artwork from outline-less COLRv1 in %s',
	async (id, subset, usesPalette) => {
		const family = { ...packageMetadata, id };
		const { compilation } = planFamily(
			family,
			{ latin: { id: 'latin', unicodeRange: 'U+0041' } },
			'static',
		);
		const source = Buffer.from(loadFontFixture('color-square.ttf'));
		// Keep the document length fixed when replacing the literal fill.
		if (usesPalette) {
			const start = source.indexOf('y="-700"');
			const end = source.indexOf('/>', start);
			source.write(
				'width="5" height="7" fill="var(--color0)"'.padEnd(end - start),
				start,
			);
		}
		const sources = new Map([[family.previewSource, source]]);
		await withFontContext(async (context) => {
			const { faces, fonts } = await compileFamily(
				context,
				compilation,
				sources,
			);
			const base = `${id}-${subset}-400-normal`;
			expect(faces).toHaveLength(1);
			expect(faces[0].sources).toEqual([
				{ filename: `${base}.woff2`, format: 'woff2', tech: 'color-COLRv1' },
				{ filename: `${base}-svg.woff2`, format: 'woff2', tech: 'color-SVG' },
			]);

			const [primary, fallback] = await Promise.all(
				faces[0].sources.map(({ filename }) =>
					inspectFont(context, fontBytes(fonts, filename)),
				),
			);
			expect(summarizeFont(primary).colorTables).toEqual(['COLR', 'CPAL']);
			expect(summarizeFont(fallback).colorTables).toEqual(
				usesPalette ? ['CPAL', 'SVG '] : ['SVG '],
			);
			expect(fallback.coverage.equals(primary.coverage)).toBe(true);
		});
	},
);

it('keeps dashes, isolates and narrow spaces in Latin and pairs accents per source', async () => {
	const out = await temporaryDirectory('fontsource-accents');
	// Extend format 4 cmap segments in Recursive. Only coverage matters,
	// not the outlines these codepoints borrow from the fixture.
	const source = loadVariableFontFixture();
	const cmap = fontTable(source, 'cmap');
	const format4 = cmap.subarray(cmap.readUInt32BE(8));
	const ends = 14;
	const starts = ends + format4.readUInt16BE(6) + 2;
	format4.writeUInt16BE(0x0107, starts + 5 * 2); // ć … dotless i
	format4.writeUInt16BE(0x2010, starts + 19 * 2); // U+2010–2014
	format4.writeUInt16BE(0x202f, ends + 23 * 2); // U+2026–202F
	format4.writeUInt16BE(0x2066, starts + 27 * 2); // U+2066–2074

	const { snapshot } = recursiveFixture(source);
	const [family] = snapshot.families;
	family.provider = 'google';
	// Both weights have dotless i and the acute mark, but only 400 has ć.
	const bold = recursiveFixture();
	family.sources.push(...bold.snapshot.families[0].sources);
	family.distribution.static.push({
		weight: 700,
		style: 'normal',
		source: bold.sha256,
	});
	family.distribution.characters.subsets.push({
		id: 'latin-ext',
		definition: 'latin-ext',
	});
	const { inputs } = await writeBuildInputs(out, {
		source,
		snapshot: {
			...snapshot,
			subsets: {
				latin: { id: 'latin', unicodeRange: 'U+0020-007E' },
				'latin-ext': { id: 'latin-ext', unicodeRange: 'U+0107, U+0131' },
			},
		},
	});
	await writeFile(join(inputs, 'recursive/sources', bold.sha256), bold.source);
	const [{ artifact }] = await buildArtifacts(['recursive'], { inputs, out });
	const weights = join(
		out,
		'prepared/recursive/static',
		artifact,
		'latin-ext.css',
	);
	await expect(await readFile(weights, 'utf8')).toMatchFileSnapshot(
		'./__snapshots__/accent-weights.css',
	);

	await withFontContext(async (context) => {
		for (const kind of ['static', 'variable']) {
			const root = join(out, 'prepared/recursive', kind, artifact);
			const css = await readFile(join(root, 'index.css'), 'utf8');
			await expect(css).toMatchFileSnapshot(
				`./__snapshots__/accent-${kind}.css`,
			);

			// A CSS-only fix for #2066 still lets the word disappear with a fallback.
			const variant = kind === 'static' ? '400' : 'wght';
			const file = `files/recursive-latin-${variant}-normal.woff2`;
			const font = await inspectFont(context, await readFile(join(root, file)));
			expect(summarizeFont(font).unicodeRange).toBe(
				'U+0020-007E, U+2010-2012, U+202F, U+2066-2069',
			);
		}
	});
});

it('replans default precedence from reused faces exactly as in a fresh build', async () => {
	const { snapshot, source, sha256 } = slicedRecursiveFixture();
	const family = RegistryFamilyDetailSchema.parse(snapshot.families[0]);
	const latin = planFamily(family, snapshot.subsets, 'variable');
	snapshot.families[0].distribution.characters.defaultSubset = 'japanese';
	const updated = RegistryFamilyDetailSchema.parse(snapshot.families[0]);
	const japanese = planFamily(updated, snapshot.subsets, 'variable');
	expect(identity.compilationIdentity('compiler', japanese.compilation)).toBe(
		identity.compilationIdentity('compiler', latin.compilation),
	);

	await withFontContext(async (context) => {
		const sources = new Map([[sha256, source]]);
		const original = await compileFamily(context, latin.compilation, sources);
		const previous = preparedOutput(family, latin, 'a'.repeat(64), original);
		const artifact = 'b'.repeat(64);
		const reused = preparedOutput(
			updated,
			japanese,
			artifact,
			previous.manifest,
		);
		const fresh = preparedOutput(
			updated,
			japanese,
			artifact,
			await compileFamily(context, japanese.compilation, sources),
		);
		expect(reused.manifest).toEqual(fresh.manifest);
		expect(reused.view).toEqual(fresh.view);
		const { faces, entrypoints } = reused.manifest.manifest;
		expect(
			entrypoints['index.css'].map(
				(i) => faces[i].sliceIndex || faces[i].subset,
			),
		).toEqual(['latin', 'vietnamese', 7, 12]);
	});
});

it.each([
	['static', [7, 12, 0], ['recursive-emoji-400-normal.woff2']],
	['variable', [7, 12], undefined],
] as const)(
	'ships the expected emoji files and imports for %s packages',
	async (kind, inventory, standalone) => {
		const { snapshot, source, sha256 } = slicedRecursiveFixture('emoji');
		const family = RegistryFamilyDetailSchema.parse(snapshot.families[0]);
		const plan = planFamily(family, snapshot.subsets, kind);
		await withFontContext(async (context) => {
			const compiled = await compileFamily(
				context,
				plan.compilation,
				new Map([[sha256, source]]),
			);
			const { faces, entrypoints } = planOutput(plan, compiled.faces);
			const emoji = faces.filter((face) => face.subset === 'emoji');
			expect(emoji.map((face) => face.sliceIndex)).toEqual(inventory);
			expect(
				entrypoints['emoji.css']?.map((i) => faces[i].sources[0].filename),
			).toEqual(standalone);
		});
	},
);

it('keeps ordinary imports when another weight has whole-font artwork', async () => {
	const bold = '3'.repeat(64);
	const family = {
		...packageMetadata,
		id: 'mixed-weights',
		distribution: {
			...packageMetadata.distribution,
			static: [
				{
					weight: 400,
					style: 'normal' as const,
					source: packageMetadata.previewSource,
				},
				{ weight: 700, style: 'normal' as const, source: bold },
			],
		},
	};
	const plan = planFamily(
		family,
		{ latin: { id: 'latin', unicodeRange: 'U+0000-00FF' } },
		'static',
	);
	await withFontContext(async (context) => {
		const result = await compileFamily(
			context,
			plan.compilation,
			new Map([
				[family.previewSource, loadStaticFontFixture()],
				[bold, loadFontFixture('color-square.ttf')],
			]),
		);
		const { faces, entrypoints } = planOutput(plan, result.faces);
		expect(entrypoints['latin.css'].map((i) => faces[i].weight)).toEqual([
			400, 700,
		]);
		expect(entrypoints['latin-400.css']).toHaveLength(1);
		expect(entrypoints['extra-400.css']).toHaveLength(1);
		expect(
			faces[entrypoints['latin-700.css'][0]].sources.map((file) => file.tech),
		).toEqual(['color-COLRv1', 'color-SVG']);
	});
});

it('keeps standalone SVG and its palette in one unqualified whole font', async () => {
	const family = {
		...packageMetadata,
		id: 'new-tallies',
		classifications: ['symbols' as const],
	};
	const source = Buffer.from(loadFontFixture('color-square.ttf'));
	// Model an SVG source with a palette but no COLR table.
	source.write('COLD', source.indexOf('COLR'));
	await withFontContext(async (context) => {
		const { fonts, faces } = await compileFamily(
			context,
			planFamily(family, {}, 'static').compilation,
			new Map([[family.previewSource, source]]),
		);
		const filename = 'new-tallies-symbols-400-normal.woff2';
		expect(faces[0].sources).toEqual([{ filename, format: 'woff2' }]);
		const font = await inspectFont(context, fontBytes(fonts, filename));
		expect(summarizeFont(font).colorTables).toEqual(['CPAL', 'SVG ']);
	});
});

it('restores missing artwork without adding stylistic sets to painted subsets', async () => {
	const family = { ...packageMetadata, id: 'painted' };
	// A and B are the same square. ss01 swaps the ordinary and painted glyphs.
	const source = loadFontFixture('stylistic-square.ttf');
	const { compilation } = planFamily(
		family,
		{
			first: { id: 'first', unicodeRange: 'U+0041' },
			second: { id: 'second', unicodeRange: 'U+0042' },
		},
		'static',
	);
	await withFontContext(async (context) => {
		const { faces, fonts, outlinePreviews } = await compileFamily(
			context,
			compilation,
			new Map([[family.previewSource, source]]),
		);
		expect(outlinePreviews).toEqual([family.previewSource]);
		expect(faces).toHaveLength(2);
		for (const face of faces) {
			const base = `painted-${face.subset}-400-normal`;
			expect(face.sources).toEqual([
				{ filename: `${base}.woff2`, format: 'woff2', tech: 'color-COLRv1' },
				{ filename: `${base}-mono.woff2`, format: 'woff2' },
			]);
			for (const { filename, tech } of face.sources) {
				const font = await inspectFont(context, fontBytes(fonts, filename));
				expect(summarizeFont(font).colorTables).toEqual(
					tech ? ['COLR', 'CPAL'] : [],
				);
				expect([...font.coverage]).toEqual([face.subset === 'first' ? 65 : 66]);
				expect(font.features.gsub).toEqual(
					face.subset === 'first' ? ['ss01'] : [],
				);
			}
		}
	});
});

it('subsets native SVG with its palette instead of adding an outline file', async () => {
	const family = {
		...packageMetadata,
		id: 'mixed',
		distribution: {
			...packageMetadata.distribution,
			characters: {
				type: 'subsets' as const,
				defaultSubset: 'latin',
				subsets: [{ id: 'latin', definition: 'latin' }],
			},
		},
	};
	const { compilation } = planFamily(
		family,
		// A, B and C share an SVG document. Only A and C are requested;
		// the separate document for D must not survive the subset.
		{ latin: { id: 'latin', unicodeRange: 'U+0041, U+0043' } },
		'static',
	);
	await withFontContext(async (context) => {
		const { fonts, faces, outlinePreviews } = await compileFamily(
			context,
			compilation,
			new Map([[family.previewSource, loadFontFixture('svg-squares.ttf')]]),
		);
		expect(outlinePreviews).toBeUndefined();
		const primary = 'mixed-latin-400-normal.woff2';
		const svg = 'mixed-latin-400-normal-svg.woff2';
		expect(fonts.map((f) => f.filename).sort()).toEqual([
			`files/${svg}`,
			`files/${primary}`,
		]);
		expect(faces[0].sources).toEqual([
			{ filename: primary, format: 'woff2', tech: 'color-COLRv1' },
			// The SVG file also has outlines for browsers without color support.
			{ filename: svg, format: 'woff2' },
		]);
		const content = fontBytes(fonts, svg);
		const fallback = await inspectFont(context, content);
		expect(summarizeFont(fallback).colorTables).toEqual(['CPAL', 'SVG ']);
		expect([...fallback.coverage]).toEqual([65, 67]);
		const { bytes } = await decodeDesktopFont(context, content);
		const records = svgDocumentRecords(bytes);
		expect(
			records.map((record) => [record.readUInt16BE(0), record.readUInt16BE(2)]),
		).toEqual([
			[2, 2],
			[4, 4],
		]);
		// The two glyph ranges still point to the same SVG document.
		expect(records[0].readUInt32BE(4)).toBe(records[1].readUInt32BE(4));
		expect(Buffer.from(bytes).includes('glyph5')).toBe(false);
	});
});

it('builds verified web artifacts offline, repairs cached bytes and rejects corrupt sources', async () => {
	const directory = await temporaryDirectory('fontsource-artifacts');
	const fixture = abelFixture();
	const { snapshot } = fixture;
	const [family] = snapshot.families;
	const { inputs, sourcePath, snapshotPath } = await writeBuildInputs(
		directory,
		fixture,
	);
	const out = join(directory, 'out');

	const auto = {
		...snapshot,
		subsets: {
			// Model an overlapping space and distinct letters with Abel's A–C.
			latin: { id: 'latin', unicodeRange: 'U+0020, U+0041-0042' },
			adlam: { id: 'adlam', unicodeRange: 'U+0020, U+0043' },
		},
		families: [
			{
				...family,
				languages: ['ff_Adlm'],
				provider: 'fontsource',
				distribution: { ...family.distribution, characters: { type: 'all' } },
			},
		],
	};
	// An empty frozen snapshot is corrupt, not permission to fetch fresh inputs.
	await writeFile(snapshotPath, '');
	await expect(buildArtifacts(['abel'], { inputs, out })).rejects.toThrow(
		SyntaxError,
	);
	await writeJson(snapshotPath, { ...auto, subsets: {} });
	await expect(buildArtifacts(['abel'], { inputs, out })).rejects.toThrow(
		'new --inputs directory',
	);
	await writeJson(snapshotPath, auto);
	const [split] = await buildArtifacts(['abel'], { inputs, out });
	const index = join(out, 'prepared/abel/static', split.artifact, 'index.css');
	await expect(await readFile(index, 'utf8')).toMatchFileSnapshot(
		'./__snapshots__/automatic-static.css',
	);
	expect({
		defaultSubset: describePackage(split.metadata, split.manifest)
			.defaultSubset,
		subsets: split.manifest.faces.map((face) => face.subset),
		entrypoints: split.manifest.entrypoints,
	}).toMatchSnapshot('automatic subsets');
	await writeJson(snapshotPath, snapshot);
	const [first] = await buildArtifacts(['abel'], { inputs, out });
	expect({
		files: first.files.map(({ path }) => path),
		faces: first.manifest.faces,
	}).toMatchSnapshot('prepared static output');
	const prefix = join(out, `prepared/abel/static/${first.artifact}`);
	for (const file of first.files) {
		const bytes = await readFile(join(prefix, file.path));
		expect(bytes.byteLength).toBe(file.size);
		expect(hash('sha256', bytes)).toBe(file.sha256);
	}

	const css = first.files.find(({ path }) => path === '400.css');
	expect.assert(css);
	const cached = join(prefix, css.path);
	await writeFile(cached, 'stale');
	expect(await buildArtifacts(['abel'], { inputs, out })).toEqual([first]);
	expect(hash('sha256', await readFile(cached))).toBe(css.sha256);
	await writeFile(sourcePath, 'changed');
	await expect(buildArtifacts(['abel'], { inputs, out })).rejects.toThrow(
		'source integrity mismatch',
	);

	// Keep the registry unreachable until all offline checks have finished.
	const { options, heads } = await staging();
	expect(await buildArtifacts(['abel'], options)).toEqual([first]);
	// Probe only once per distinct file, even for identical CSS aliases.
	const hashes = new Set(first.files.map((file) => file.sha256));
	expect(heads.sort()).toEqual(
		[
			`prepared/abel/static/${first.artifact}/manifest.json`,
			...[...hashes].map((hash) => `blobs/sha256/${hash}`),
		].sort(),
	);
});

async function staging() {
	const directory = await temporaryDirectory('fontsource-stage');
	const options = {
		revision: 'a'.repeat(40),
		stage: join(directory, 'shard.json'),
	};
	serveAbel(options.revision);
	return { options, ...mockArtifactBucket() };
}

// Seed the live index from a real completed stage, never a fabricated manifest.
async function liveAbel() {
	const { options, objects, uploaded } = await staging();
	const [first] = await buildArtifacts(['abel'], options);
	const catalog = await readFile(options.stage, 'utf8');
	await rm(options.stage);
	uploaded.length = 0;
	serveLiveCatalog(options.revision, catalog);
	const prefix = `prepared/abel/static/${first.artifact}`;
	const font = first.files.find((file) => file.path.endsWith('.woff2'));
	expect.assert(font);
	return {
		options,
		objects,
		uploaded,
		first,
		font,
		key: `blobs/sha256/${font.sha256}`,
		marker: `${prefix}/manifest.json`,
	};
}

it('publishes the completion marker last and resumes a stage without uploading twice', async () => {
	const { options, uploaded } = await staging();
	server.use(
		http.put(
			`${artifacts}/blobs/sha256/*`,
			() => new Response(null, { status: 403 }),
			{ once: true },
		),
	);
	await expect(buildArtifacts(['abel'], options)).rejects.toThrow(
		'Unable to upload blobs/sha256/',
	);
	expect(uploaded.some((key) => key.endsWith('.json'))).toBe(false);
	const stats = buildStats();
	const [first] = await buildArtifacts(['abel'], options, stats);
	expect(uploaded).not.toContain('prepared/abel/current.json');
	expect(uploaded.at(-1)).toBe(
		`prepared/abel/static/${first.artifact}/manifest.json`,
	);
	const staged = await readFile(options.stage, 'utf8');
	expect(JSON.parse(staged)).toEqual({ abel: first.artifact });
	await rm(options.stage);
	uploaded.length = 0;
	expect(await buildArtifacts(['abel'], options, stats)).toEqual([]);
	expect(uploaded).toEqual([]);
	expect(await readFile(options.stage, 'utf8')).toBe(staged);
	expect(stats).toEqual({ compiled: 1, complete: 1, reused: 0, failed: 0 });
});

it('forces a rebuild only for the exact live artifact, even with a completion marker', async () => {
	const { options, objects, uploaded, key, marker, first } = await liveAbel();
	const force = { revision: options.revision, force: true as const };
	await expect(buildArtifacts([], force)).rejects.toThrow(
		'at least one family',
	);
	await expect(buildArtifacts(['absent'], force)).rejects.toThrow(
		'live family IDs',
	);
	serveAbel(options.revision, 'Changed');
	await expect(buildArtifacts(['abel'], force)).rejects.toThrow(
		'cannot rebuild a different live artifact',
	);
	expect(uploaded).toEqual([]);

	const download = serveAbel(options.revision);
	const original = objects.get(key);
	expect.assert(original);
	objects.delete(key);
	const completed = objects.get(marker);
	expect(await buildArtifacts(['abel'], force)).toEqual([first]);
	expect(download).toHaveBeenCalledOnce();
	expect(await objects.get(key)?.bytes()).toEqual(await original.bytes());
	expect(objects.get(marker)).toBe(completed);
});

it('does not recompile or publish when a previous file fails verification or cannot be read', async () => {
	const { options, objects, key, font } = await liveAbel();
	const incremental = {
		...options,
		base: options.revision,
		revision: 'b'.repeat(40),
	};
	const download = serveAbel(incremental.revision, 'New Abel');
	objects.set(
		key,
		new Response(new Uint8Array(font.size), {
			headers: { 'x-amz-meta-sha256': font.sha256 },
		}),
	);
	await expect(buildArtifacts(['abel'], incremental)).rejects.toThrow(
		`Corrupt ${key}`,
	);
	await expect(readFile(options.stage)).rejects.toMatchObject({
		code: 'ENOENT',
	});
	await skipR2Retries();
	for (const status of [403, 500]) {
		server.use(
			http.get(`${artifacts}/${key}`, () => new Response(null, { status }), {
				once: true,
			}),
		);
		await expect(buildArtifacts(['abel'], incremental)).rejects.toThrow(
			`Unable to read ${key}`,
		);
		await expect(readFile(options.stage)).rejects.toMatchObject({
			code: 'ENOENT',
		});
	}
	expect(download).not.toHaveBeenCalled();
});

it('reuses verified fonts and regenerates CSS when the family name changes', async () => {
	const { options, objects, uploaded, first, font } = await liveAbel();
	const incremental = {
		...options,
		base: options.revision,
		revision: 'b'.repeat(40),
	};
	const download = serveAbel(incremental.revision, 'New Abel');
	const stats = buildStats();
	const [updated] = await buildArtifacts(['abel'], incremental, stats);
	expect(stats).toEqual({ compiled: 0, complete: 0, reused: 1, failed: 0 });
	expect(updated.artifact).not.toBe(first.artifact);
	expect(updated.files.find((file) => file.path === font.path)?.sha256).toBe(
		font.sha256,
	);
	expect(
		updated.files.find((file) => file.path === 'index.css')?.sha256,
	).not.toBe(first.files.find((file) => file.path === 'index.css')?.sha256);
	expect(download).not.toHaveBeenCalled();

	const priorHashes = new Set(first.files.map((file) => file.sha256));
	const expected = new Set(
		updated.files
			.filter((file) => !priorHashes.has(file.sha256))
			.map((file) => `blobs/sha256/${file.sha256}`),
	);
	expect(uploaded.filter((path) => path.startsWith('blobs/')).sort()).toEqual(
		[...expected].sort(),
	);
	for (const file of updated.files) {
		expect(objects.has(`blobs/sha256/${file.sha256}`)).toBe(true);
	}
});

it('withholds both completion markers when families share a corrupt blob', async () => {
	const { options, objects, uploaded, key, marker } = await liveAbel();
	objects.get(key)?.headers.set('x-amz-meta-sha256', '0'.repeat(64));
	await expect(
		buildArtifacts(['abel'], { revision: options.revision, force: true }),
	).rejects.toThrow('Existing R2 object does not match');
	objects.delete(marker);
	await expect(buildArtifacts(['abel', 'sibling'], options)).rejects.toThrow(
		'Failed artifact families: abel, sibling',
	);
	expect(uploaded.some((key) => key.endsWith('/manifest.json'))).toBe(false);
	await expect(readFile(options.stage)).rejects.toMatchObject({
		code: 'ENOENT',
	});
});

it('recovers a missing subset for the next family without publishing a partial shard', async () => {
	const { options, uploaded } = await staging();
	server.use(http.get(`${api}/subsets/latin`, unavailable, { once: true }));
	await expect(buildArtifacts(['first', 'second'], options)).rejects.toThrow(
		'Failed artifact families: first',
	);
	expect(uploaded.at(-1)).toMatch(
		/^prepared\/second\/static\/\w+\/manifest.json$/,
	);
	await expect(readFile(options.stage)).rejects.toMatchObject({
		code: 'ENOENT',
	});
});

it('stops a shard after five distinct family failures', async () => {
	const { options } = await staging();
	server.use(http.get(`${api}/families/:id`, unavailable));
	const stats = buildStats();
	await expect(
		buildArtifacts(['a', 'a', 'b', 'c', 'd', 'e', 'f'], options, stats),
	).rejects.toThrow('Failed artifact families: a, b, c, d, e');
	expect(stats.failed).toBe(5);
	await expect(readFile(options.stage)).rejects.toMatchObject({
		code: 'ENOENT',
	});
});

it.each([
	['opsz', 8, 14, 20],
	['wdth', 75, 100, 125],
] as const)(
	'pins %s only in static and weight-only files',
	async (tag, min, pin, max) => {
		const { snapshot, source, sha256 } = recursiveFixture(
			loadAxisFixture(tag, min, max),
		);
		const [input] = snapshot.families;
		input.sources[0].axes.push({ tag, min, default: min, max });
		input.distribution.variable.push({
			axisKey: tag,
			style: 'normal',
			source: sha256,
		});
		const family = RegistryFamilyDetailSchema.parse({
			...input,
			distribution: { ...input.distribution, axisDefaults: { [tag]: pin } },
		});
		const sources = new Map([[sha256, source]]);
		const subsets = { latin: { id: 'latin', unicodeRange: 'U+0072' } };
		await withFontContext(async (context) => {
			const compile = (kind: 'static' | 'variable') =>
				compileFamily(
					context,
					planFamily(family, subsets, kind).compilation,
					sources,
				);
			const advance = async (fonts: FontAsset[], variant: string) => {
				const content = fontBytes(
					fonts,
					`recursive-latin-${variant}-normal.woff2`,
				);
				const { bytes } = await decodeDesktopFont(context, content);
				return subsetAdvance(bytes);
			};
			const fixed = await compile('static');
			const variable = await compile('variable');
			const { manifest } = preparedOutput(
				family,
				planFamily(family, subsets, 'static'),
				'a'.repeat(64),
				fixed,
			);
			expect(manifest.metadata.distribution).not.toHaveProperty('axisDefaults');
			expect(await advance(fixed.fonts, '400')).toBe(525);
			expect(await advance(variable.fonts, 'wght')).toBe(525);
			expect(await advance(variable.fonts, tag)).toBe(450);
			const face = variable.faces.find((face) => face.axisKey === tag);
			expect(face?.axes).toContainEqual({
				tag,
				min,
				default: min,
				max,
			});
		});
	},
);

it('omits remaining characters only for explicitly selected packages', () => {
	const { snapshot } = recursiveFixture();
	const family = RegistryFamilyDetailSchema.parse({
		...snapshot.families[0],
		provider: 'google',
	});
	const subsets = { latin: RegistrySubsetSchema.parse(snapshot.subsets.latin) };
	const kinds = ['static', 'variable'] as const;
	const preserved = RegistryFamilyDetailSchema.parse({
		...family,
		provider: 'fontsource',
		distribution: {
			...family.distribution,
			characters: { ...family.distribution.characters, includeExtra: true },
		},
	});
	expect(planFamily(preserved, subsets, 'static')).toEqual(
		planFamily(family, subsets, 'static'),
	);
	for (const omitExtra of [undefined, ['static'], ['variable'], [...kinds]]) {
		const current = RegistryFamilyDetailSchema.parse({
			...family,
			distribution: { ...family.distribution, omitExtra },
		});
		for (const kind of kinds) {
			const { compilation } = planFamily(current, subsets, kind);
			expect(compilation.includeRemainingCharacters).toBe(
				!omitExtra?.includes(kind),
			);
		}
	}
	for (const omitExtra of [[], ['static', 'static'], ['variable'], ['both']]) {
		expect(
			RegistryFamilyDetailSchema.safeParse({
				...family,
				distribution: {
					...family.distribution,
					variable: undefined,
					omitExtra,
				},
			}).success,
		).toBe(false);
	}
});

it('invalidates only the affected compilation unless coverage or the engine changes', () => {
	const { snapshot } = recursiveFixture();
	const family = RegistryFamilyDetailSchema.parse(snapshot.families[0]);
	const subsets = { latin: RegistrySubsetSchema.parse(snapshot.subsets.latin) };
	const keys = (compiler = 'a') =>
		(['static', 'variable'] as const).map((kind) =>
			identity.compilationIdentity(
				compiler,
				planFamily(family, subsets, kind).compilation,
			),
		);
	const original = keys();
	const source = family.sources[0];
	if (source.type !== 'variable') {
		throw new Error('Expected variable fixture');
	}
	source.axes[0].max = 900;
	const changed = keys();
	expect(changed[0]).toBe(original[0]);
	expect(changed[1]).not.toBe(original[1]);
	subsets.latin.unicodeRange = 'U+0030-0038';
	const narrowed = keys();
	for (const i of [0, 1]) {
		expect(narrowed[i]).not.toBe(changed[i]);
		expect(keys('b')[i]).not.toBe(narrowed[i]);
	}
});

it('pins both package kinds to one identity and rejects an invalid second kind', async () => {
	const directory = await temporaryDirectory('fontsource-family-artifacts');
	const fixture = recursiveFixture();
	const { snapshot } = fixture;
	const [family] = snapshot.families;
	const { inputs, snapshotPath } = await writeBuildInputs(directory, fixture);
	const out = join(directory, 'out');
	const first = await buildArtifacts(['recursive'], { inputs, out });
	expect(first.map((item) => item.kind)).toEqual(['static', 'variable']);
	expect(first[0].artifact).toBe(first[1].artifact);
	const digits = await readFile(
		join(
			out,
			'prepared/recursive/static',
			first[0].artifact,
			'files/recursive-latin-400-normal.woff2',
		),
	);
	await withFontContext(async (context) => {
		expect((await inspectFont(context, digits)).features.gsub).toContain(
			'pnum',
		);
	});
	family.sources[0].axes[0].max = 2000;
	await writeJson(snapshotPath, snapshot);
	await expect(
		buildArtifacts(['recursive'], { inputs, out }),
	).rejects.toThrow();
	family.sources[0].axes[0].max = 1000;
	const { static: _removed, ...variableOnly } = family.distribution;
	await writeJson(snapshotPath, {
		...snapshot,
		families: [{ ...family, distribution: variableOnly }],
	});
	const [latest] = await buildArtifacts(['recursive'], { inputs, out });
	expect(latest.kind).toBe('variable');
	expect(latest.artifact).not.toBe(first[0].artifact);
});
