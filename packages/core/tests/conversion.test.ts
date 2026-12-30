import {
	fontTable,
	loadCffFontFixture,
	loadFontFixture,
	loadStaticFontFixture,
	loadStaticWoff2Fixture,
	loadVariableFontFixture,
	svgDocumentRecords,
} from '@fontsource-utils/font-fixtures';
import { describe, expect, it } from 'vitest';

import { convertFont, UnsupportedCffToTtfError, withFontContext } from '../src';
import { inspectFont } from '../src/inspection/index';

const getHeader = (bytes: Uint8Array) =>
	Buffer.from(bytes.subarray(0, 4)).toString('hex');

function highlyCompressibleSvgFont() {
	// Extend the last table with compressible whitespace inside its SVG document.
	const font = Buffer.from(loadFontFixture('color-square.ttf'));
	const padding = Buffer.alloc(56_000, 0x20);
	const svg = fontTable(font, 'SVG ');
	const [document] = svgDocumentRecords(font);
	document.writeUInt32BE(document.readUInt32BE(8) + padding.length, 8);
	font.writeUInt32BE(svg.length + padding.length, font.indexOf('SVG ') + 12);
	const end = font.indexOf('</svg>');
	return Buffer.concat([font.subarray(0, end), padding, font.subarray(end)]);
}

describe('convertFont smoke tests', () => {
	it.each([
		['static', loadStaticFontFixture],
		['variable', loadVariableFontFixture],
	] as const)(
		'preserves full %s font coverage, features, and axes in WOFF2',
		async (_name, loadFixture) => {
			const source = loadFixture();
			await withFontContext(async (ctx) => {
				const before = await inspectFont(ctx, source);
				const [compressed] = await convertFont(
					ctx,
					source,
					['woff2'],
					'preview.ttf',
				);
				const after = await inspectFont(ctx, compressed.data);
				expect(after.coverage.equals(before.coverage)).toBe(true);
				expect(after).toEqual(before);
				expect(compressed.data.byteLength).toBeLessThan(source.byteLength);
			});
		},
		30_000,
	);

	it('round-trips WOFF2 even when repetitive artwork compresses beyond the decoder limit', async () => {
		const source = highlyCompressibleSvgFont();

		await withFontContext(async (ctx) => {
			const [compressed] = await convertFont(
				ctx,
				source,
				['woff2'],
				'square.ttf',
			);
			const decoded = await ctx.compressionContext.decompressToTTF(
				compressed.data,
			);
			expect(fontTable(decoded, 'SVG ').equals(fontTable(source, 'SVG '))).toBe(
				true,
			);
		});
	});

	it('converts a TTF fixture into multiple output formats', async () => {
		const buffer = loadStaticFontFixture();

		await withFontContext(async (ctx) => {
			const results = await convertFont(
				ctx,
				buffer,
				['woff2', 'woff', 'ttf'],
				'custom-name.ttf',
			);

			expect(
				results.map((result) => ({
					filename: result.filename,
					format: result.format,
					size: result.data.length,
					header: getHeader(result.data),
				})),
			).toMatchSnapshot();

			expect(results.find((result) => result.format === 'ttf')?.data).toEqual(
				buffer,
			);
		});
	});

	it('keeps the basename of a compressed input with multiple extensions', async () => {
		await withFontContext(async (ctx) => {
			const [result] = await convertFont(
				ctx,
				loadStaticWoff2Fixture(),
				['woff2'],
				'Display.Bold.woff2',
			);
			expect(result.filename).toBe('Display.Bold.woff2');
			expect(getHeader(result.data)).toBe('774f4632');
		});
	});

	it('preserves CFF outlines in WOFF and rejects TTF output', async () => {
		await withFontContext(async (ctx) => {
			const source = loadCffFontFixture();
			await expect(
				convertFont(ctx, source, ['ttf'], 'synthetic-cff.otf'),
			).rejects.toThrow(UnsupportedCffToTtfError);
			const [woff] = await convertFont(
				ctx,
				source,
				['woff'],
				'synthetic-cff.otf',
			);
			expect((await inspectFont(ctx, woff.data)).tables).toContain('CFF ');
		});
	});
});
