import {
	loadCffFontFixture,
	loadStaticFontFixture,
	loadStaticWoff2Fixture,
	loadVariableFontFixture,
} from '@fontsource-utils/font-fixtures';
import { describe, expect, it } from 'vitest';

import { convertFont, UnsupportedCffToTtfError, withFontContext } from '../src';
import { inspectFont } from '../src/inspection/index';

const getHeader = (bytes: Uint8Array) =>
	Buffer.from(bytes.subarray(0, 4)).toString('hex');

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
