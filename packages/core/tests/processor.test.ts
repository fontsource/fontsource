import {
	fontBytes,
	fontTable,
	loadCffFontFixture,
	loadFontFixture,
	loadStaticFontFixture,
	loadStaticWoff2Fixture,
	loadVariableFontFixture,
	subsetAdvance,
	svgDocumentRecords,
} from '@fontsource-utils/font-fixtures';
import { describe, expect, it } from 'vitest';

import {
	buildFont,
	compileFont,
	decodeDesktopFont,
	type FontBuildConfig,
	type FontBuildResult,
	UnicodeSet,
	withFontContext,
} from '../src';
import { inspectFont } from '../src/inspection/index';

const build = (
	config: FontBuildConfig,
	options?: Parameters<typeof buildFont>[2],
) => withFontContext((ctx) => buildFont(ctx, config, options));
// Snapshot public output without embedding compressed binary bytes.
const packageOutput = (result: FontBuildResult) => ({
	css: [...Map.groupBy(result.css, (file) => file.content)].map(
		([content, files]) => ({
			filenames: files.map((file) => file.filename),
			content,
		}),
	),
	faces: result.faces,
	entrypoints: result.entrypoints,
	files: result.fonts.map(({ filename, format }) => ({ filename, format })),
});

describe('buildFont integration with real fixtures', () => {
	it('preserves full coverage for compressed inputs and groups formats', async () => {
		const source = loadStaticWoff2Fixture();
		const result = await build(
			{
				family: 'Abel',
				characters: 'all',
				formats: ['woff2', 'woff'],
				targets: [{ type: 'static', source, weight: 400, style: 'normal' }],
			},
			{
				css: {
					display: 'block',
					resolver: ({ source }) => `/fonts/${source.filename}`,
				},
			},
		);
		await withFontContext(async (ctx) => {
			const original = await inspectFont(ctx, source);
			for (const font of result.fonts) {
				const { coverage } = await inspectFont(ctx, font.content);
				expect(coverage.equals(original.coverage)).toBe(true);
			}
		});
		expect(packageOutput(result)).toMatchSnapshot();
	});
	it.each([
		['Recursive', loadVariableFontFixture, 300, true],
		['Abel', loadStaticFontFixture, 471, false],
	] as const)(
		'retains the original .notdef only for outline-free WOFF2 subsets of %s',
		async (family, load, advance, hasOutline) => {
			await withFontContext(async (ctx) => {
				const { fonts } = await buildFont(ctx, {
					family,
					characters: [
						{ subset: 'space', codepoints: new UnicodeSet(' ') },
						{ subset: 'latin', codepoints: new UnicodeSet('AB') },
					],
					targets: [
						{ type: 'static', source: load(), weight: 400, style: 'normal' },
					],
					formats: ['woff2', 'woff'],
				});
				const hasNotdef: Record<string, boolean> = {};
				const spaceAdvances: number[] = [];
				for (const { filename, content } of fonts) {
					const { bytes } = await decodeDesktopFont(ctx, content);
					// Glyph zero is .notdef. Its end is the second short loca offset.
					hasNotdef[filename] = fontTable(bytes, 'loca').readUInt16BE(2) > 0;
					const space = filename.includes('-space-');
					const { coverage } = await inspectFont(ctx, bytes);
					expect([...coverage]).toEqual(space ? [32] : [65, 66]);
					if (space) {
						spaceAdvances.push(subsetAdvance(bytes));
					}
				}
				expect(spaceAdvances).toEqual([advance, advance]);
				const prefix = `files/${family.toLowerCase()}`;
				expect(hasNotdef).toEqual({
					[`${prefix}-space-400-normal.woff2`]: hasOutline,
					[`${prefix}-space-400-normal.woff`]: false,
					[`${prefix}-latin-400-normal.woff2`]: false,
					[`${prefix}-latin-400-normal.woff`]: false,
				});
			});
		},
	);
	it('omits empty color tables only from the monochrome subset', async () => {
		const source = loadFontFixture('color-square.ttf');
		// Extend the format 4 segment for A (glyph 2) to map @ to its
		// monochrome layer (glyph 1) without adding another fixture.
		const cmap = fontTable(source, 'cmap');
		const segment = cmap.readUInt32BE(8);
		cmap.writeUInt16BE(0x40, segment + 20);

		await withFontContext(async (ctx) => {
			const config: FontBuildConfig = {
				family: 'Square',
				characters: [
					{ subset: 'color', codepoints: new UnicodeSet('A') },
					{ subset: 'mono', codepoints: new UnicodeSet('@') },
				],
				targets: [{ type: 'static', source, weight: 400, style: 'normal' }],
			};
			const { fonts } = await buildFont(ctx, {
				...config,
				formats: ['woff2', 'woff'],
			});
			expect(fonts).toHaveLength(4);
			for (const { filename, content } of fonts) {
				const { tables, coverage } = await inspectFont(ctx, content);
				const color = filename.includes('-color-');
				expect([...coverage]).toEqual(color ? [65] : [64]);
				expect(
					tables.filter((tag) => tag === 'COLR' || tag === 'CPAL'),
				).toEqual(color ? ['COLR', 'CPAL'] : []);
			}

			// Empty the layer as well. Only WOFF2 should retain .notdef.
			const loca = fontTable(source, 'loca');
			const end = loca.readUInt16BE(2);
			loca.writeUInt16BE(end, 4);
			loca.writeUInt16BE(end, 6);
			const both = await buildFont(ctx, {
				...config,
				formats: ['woff', 'woff2'],
			});
			const legacy = await buildFont(ctx, { ...config, formats: ['woff'] });
			expect(both.fonts.filter((font) => font.format === 'woff')).toEqual(
				legacy.fonts,
			);
			const mono = both.fonts.find((font) =>
				font.filename.endsWith('-mono-400-normal.woff2'),
			);
			if (!mono) {
				throw new Error('Missing monochrome WOFF2');
			}
			const { bytes } = await decodeDesktopFont(ctx, mono.content);
			expect(fontTable(bytes, 'loca').readUInt16BE(2)).toBeGreaterThan(0);
			expect((await inspectFont(ctx, bytes)).tables).not.toContain('COLR');
		});
	});
	it('reports uncovered color subsets without inventing a fallback', async () => {
		const source = Buffer.from(loadFontFixture('color-square.ttf'));
		source.write('NONE', source.indexOf('SVG '));
		await withFontContext(async (ctx) => {
			const { faces, unsupportedColor } = await compileFont(ctx, {
				family: 'Square',
				characters: 'all',
				targets: [{ type: 'static', source, weight: 400, style: 'normal' }],
			});
			expect(unsupportedColor).toEqual(['full']);
			expect(faces[0]?.sources).toEqual([
				{ format: 'woff2', filename: 'square-full-400-normal.woff2' },
			]);
		});
	});
	it('uses the outlines when an optional SVG document references a missing glyph', async () => {
		const source = loadFontFixture('svg-squares.ttf');
		const [first] = svgDocumentRecords(source);
		first.writeUInt16BE(0xffff, 2); // Invalid last glyph ID.

		const { faces } = await build({
			family: 'Squares',
			characters: 'all',
			targets: [{ type: 'static', source, weight: 400, style: 'normal' }],
		});
		expect(faces[0]?.sources.map(({ filename }) => filename)).toEqual([
			'squares-full-400-normal.woff2',
			'squares-full-400-normal-mono.woff2',
		]);
	});
	it('does not mistake a collapsed variable color layer for a space', async () => {
		// B has no base outline. Its color layer has zero width at 400 but
		// opens into a square at 700. The space is a truly empty composite.
		await withFontContext(async (ctx) => {
			const { faces, unsupportedColor } = await compileFont(ctx, {
				family: 'Squares',
				characters: [
					{ subset: 'letters', codepoints: new UnicodeSet('AB') },
					{ subset: 'spacing', codepoints: new UnicodeSet('C ') },
				],
				targets: [
					{
						type: 'variable',
						source: loadFontFixture('variable-paint.ttf'),
						style: 'normal',
						axisKey: 'wght',
						axes: { wght: { min: 400, max: 700 } },
					},
				],
			});
			const sources = (subset: string) =>
				faces.find((face) => face.subset === subset)?.sources;
			expect(sources('letters')).toEqual([
				{ format: 'woff2', filename: 'squares-letters-wght-normal.woff2' },
			]);
			expect(sources('spacing')?.[1]?.filename).toBe(
				'squares-spacing-wght-normal-mono.woff2',
			);
			expect(unsupportedColor).toEqual(['letters']);
		});
	});
	it('keeps variable outlines instead of freezing SVG at the default weight', async () => {
		const source = loadFontFixture('svg-squares.ttf');
		const result = await build({
			family: 'Squares',
			characters: [{ subset: 'latin', codepoints: new UnicodeSet('AC') }],
			targets: [
				{ type: 'static', source, weight: 400, style: 'normal' },
				{ type: 'static', source, weight: 700, style: 'normal' },
				{
					type: 'variable',
					source,
					style: 'normal',
					axisKey: 'wght',
					axes: { wght: { min: 400, max: 700 } },
				},
			],
		});
		expect(result.faces.map((face) => face.sources[1]?.filename)).toEqual([
			'squares-latin-400-normal-svg.woff2',
			'squares-latin-700-normal-mono.woff2',
			'squares-latin-wght-normal-mono.woff2',
		]);
		const variable = fontBytes(
			result.fonts,
			'squares-latin-wght-normal-mono.woff2',
		);
		await withFontContext(async (context) => {
			const font = await inspectFont(context, variable);
			expect(font.weight).toEqual({ min: 400, max: 700, default: 400 });
			expect(font.tables).not.toContain('SVG ');
		});
	});
	it('labels a fixed outline with its declared distribution variant', async () => {
		const result = await build({
			family: 'Fixed',
			characters: 'all',
			targets: [
				{
					type: 'static',
					source: loadStaticFontFixture(),
					weight: 100,
					style: 'italic',
				},
			],
			formats: ['woff2'],
		});
		expect(result.fonts.map(({ filename }) => filename)).toEqual([
			'files/fixed-full-100-italic.woff2',
		]);
		expect(result.faces).toMatchObject([{ weight: 100, style: 'italic' }]);
	});
	it('builds only explicit sparse static variants and removes variable axes', async () => {
		const source = loadVariableFontFixture();
		const result = await build({
			family: 'Recursive',
			characters: [{ subset: 'latin', codepoints: UnicodeSet.range(32, 34) }],
			targets: [
				{ type: 'static', source, weight: 400, style: 'normal' },
				{ type: 'static', source, weight: 700, style: 'italic' },
			],
		});
		expect(packageOutput(result)).toMatchSnapshot();
		await withFontContext(async (ctx) => {
			for (const font of result.fonts) {
				expect((await inspectFont(ctx, font.content)).axes).toEqual([]);
			}
		});
	});
	it('keeps static variants distinct when even the normal face is slanted', async () => {
		const source = loadVariableFontFixture();
		// Restrict Recursive's fvar slnt axis to -15…-5, default -10 (16.16 fixed point).
		const fvar = fontTable(source, 'fvar');
		const slnt = fvar.indexOf('slnt');
		expect(slnt).toBeGreaterThan(0);
		fvar.writeInt32BE(-10 * 65536, slnt + 8);
		fvar.writeInt32BE(-5 * 65536, slnt + 12);

		const result = await build({
			family: 'Recursive',
			characters: [{ subset: 'latin', codepoints: UnicodeSet.range(32, 34) }],
			targets: [
				{ type: 'static', source, weight: 400, style: 'italic' },
				{ type: 'static', source, weight: 400, style: 'normal' },
			],
		});
		const css = Object.fromEntries(
			result.css.map(({ filename, content }) => [filename, content]),
		);
		await expect(css['400-italic.css']).toMatchFileSnapshot(
			'./__snapshots__/css/slanted-italic.css',
		);
		await expect(css['400.css']).toMatchFileSnapshot(
			'./__snapshots__/css/slanted-normal.css',
		);
		expect(css['index.css']).toBe(css['400.css']);
	});
	it('keeps named subset imports separate from numbered aggregate slices', async () => {
		const source = loadStaticFontFixture();
		const result = await build({
			family: 'Abel',
			characters: [
				{
					subset: 'latin',
					codepoints: new UnicodeSet([34, [32, 33], 32, 0x10ffff]),
				},
				{ subset: 'missing', codepoints: new UnicodeSet(0x10ffff) },
				{ subset: 'japanese', codepoints: new UnicodeSet('AB') },
				{ subset: 'japanese', sliceIndex: 1, codepoints: new UnicodeSet('A') },
				{ subset: 'japanese', sliceIndex: 2, codepoints: new UnicodeSet('B') },
			],
			targets: [{ type: 'static', source, weight: 400, style: 'normal' }],
		});
		expect(packageOutput(result)).toMatchSnapshot();
	});
	it('fills only the gaps in each source’s aggregate coverage, even when all slices are empty', async () => {
		const result = await build({
			family: 'Example',
			includeRemainingCharacters: true,
			characters: [
				{
					subset: 'latin',
					codepoints: new UnicodeSet([[67, 0x2212], [32, 65], 33]),
				},
				// The standalone import includes B, but the web slice does not.
				{ subset: 'symbols', codepoints: new UnicodeSet('AB') },
				{
					subset: 'symbols',
					sliceIndex: 1,
					codepoints: new UnicodeSet(0x10ffff),
				},
			],
			targets: [
				{
					type: 'static',
					source: loadStaticFontFixture(),
					weight: 400,
					style: 'normal',
				},
				{
					type: 'static',
					source: loadCffFontFixture(),
					weight: 700,
					style: 'normal',
				},
			],
		});
		const subsets = (name: string) =>
			result.entrypoints[name].map((index) => result.faces[index].subset);
		expect(subsets('index.css')).toEqual(['latin', 'extra']);
		expect(subsets('symbols-400.css')).toEqual(['symbols']);
		expect(subsets('700.css')).toEqual(['latin']);
		const extra = result.fonts.filter((asset) =>
			asset.filename.includes('-extra-'),
		);
		expect(extra).toHaveLength(1);
		await withFontContext(async (ctx) => {
			const { coverage } = await inspectFont(ctx, extra[0].content);
			expect([...coverage]).toEqual([66]);
		});
	});
	it('pins excluded axes and respects variable style selection', async () => {
		const source = loadVariableFontFixture();
		const axes = {
			wght: { min: 300, max: 1000 },
			slnt: { min: -15, max: 0 },
			CASL: { min: 0, max: 1 },
		};
		const result = await build({
			family: 'Recursive',
			characters: [{ subset: 'latin', codepoints: UnicodeSet.range(32, 34) }],
			targets: [
				{ type: 'variable', source, style: 'italic', axisKey: 'wght', axes },
				{ type: 'variable', source, style: 'normal', axisKey: 'full', axes },
			],
		});
		expect(packageOutput(result)).toMatchSnapshot();
		await withFontContext(async (ctx) => {
			for (const face of result.faces) {
				for (const { filename } of face.sources) {
					const bytes = fontBytes(result.fonts, filename);
					expect((await inspectFont(ctx, bytes)).axes, filename).toEqual(
						face.axes,
					);
				}
			}
		});
	});
	it('keeps shaping defaults but requires an override for discretionary ligatures', async () => {
		const source = loadVariableFontFixture();
		// Reuse the fixture's real denominator substitution as a discretionary
		// feature. dlig preserves the sorted feature record order of dnom.
		const offset = Buffer.from(source).indexOf('dnom');
		expect(offset).toBeGreaterThan(0);
		source.set(new TextEncoder().encode('dlig'), offset);
		const config: FontBuildConfig = {
			family: 'Recursive',
			characters: 'all',
			targets: [{ type: 'static', source, weight: 400, style: 'normal' }],
		};
		const standard = await build(config);
		const custom = await build({ ...config, featureSettings: { dlig: true } });
		await withFontContext(async (ctx) => {
			expect((await inspectFont(ctx, source)).features.gsub).toContain('dlig');
			const web = await inspectFont(ctx, standard.fonts[0].content);
			expect(web.features.gsub).not.toContain('dlig');
			expect(web.features.gsub).toEqual(
				expect.arrayContaining(['ccmp', 'locl']),
			);
			expect(web.features.gpos).toEqual(['kern', 'mark', 'mkmk']);
			expect(
				(await inspectFont(ctx, custom.fonts[0].content)).features.gsub,
			).toContain('dlig');
		});
	});
	it('rejects unavailable ranges and reports narrowed defaults correctly', async () => {
		const config: FontBuildConfig = {
			family: 'Recursive',
			characters: [{ subset: 'latin', codepoints: new UnicodeSet('A') }],
			targets: [
				{
					type: 'variable',
					source: loadVariableFontFixture(),
					style: 'normal',
					axisKey: 'wght',
					axes: { wght: { min: 200, max: 1200 } },
				},
			],
		};
		await expect(build(config)).rejects.toThrow(
			'Source does not support requested wght range 200 1200',
		);
		const target = config.targets[0];
		if (target.type !== 'variable') {
			throw new Error('Expected variable fixture');
		}
		const result = await build({
			...config,
			targets: [{ ...target, axes: { wght: { min: 400, max: 700 } } }],
		});
		expect(result.faces[0].weight).toBe('400 700');
		expect(result.faces[0].axes).toEqual([
			{ tag: 'wght', min: 400, max: 700, default: 400 },
		]);
		const index = result.css.find(({ filename }) => filename === 'index.css');
		expect.assert(index);
		await expect(index.content).toMatchFileSnapshot(
			'./__snapshots__/css/restricted-weight.css',
		);
	});
	it('builds WOFF2 directly from CFF outlines', async () => {
		const result = await build({
			family: 'Synthetic CFF',
			characters: [{ subset: 'latin', codepoints: new UnicodeSet('A') }],
			targets: [
				{
					type: 'static',
					source: loadCffFontFixture(),
					weight: 400,
					style: 'normal',
				},
			],
		});
		expect(result.fonts).toHaveLength(1);
		expect(result.fonts[0].format).toBe('woff2');
		await withFontContext(async (ctx) => {
			const output = await inspectFont(ctx, result.fonts[0].content);
			expect(output.tables).toContain('CFF ');
			expect([...output.coverage]).toEqual([65]);
			expect(result.faces[0].unicodeRange).toBe('U+41');
		});
	});
	it('deduplicates identical files and rejects distinct outputs at the same filename', async () => {
		const source = loadStaticFontFixture();
		const target = {
			type: 'static' as const,
			source,
			weight: 400,
			style: 'normal' as const,
		};
		const config = {
			family: 'Abel',
			characters: 'all' as const,
			targets: [target, target],
		};
		expect(packageOutput(await build(config))).toMatchSnapshot();

		// Change only the head table's fontRevision, keeping the variant and filename.
		const revised = Buffer.from(source);
		const head = fontTable(revised, 'head');
		head.writeUInt32BE(head.readUInt32BE(4) + 1, 4);
		await expect(
			build({
				...config,
				targets: [target, { ...target, source: revised }],
			}),
		).rejects.toThrow('Multiple distinct fonts would be written');
	});
});
