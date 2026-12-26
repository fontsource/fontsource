import { describe, expect, it } from 'vitest';

import { generateFontFilename } from '../src/utils';

describe('filename generation', () => {
	describe('static filenames', () => {
		it('should generate standard static filename', () => {
			expect(
				generateFontFilename('inter', 'latin', 400, 'normal', 0, 'woff2'),
			).toBe('inter-latin-400-normal.woff2');
		});

		it('should generate italic static filename', () => {
			expect(
				generateFontFilename('inter', 'latin', 700, 'italic', 0, 'woff2'),
			).toBe('inter-latin-700-italic.woff2');
		});

		it('should generate sliced static filename', () => {
			expect(
				generateFontFilename(
					'noto-sans-jp',
					'japanese',
					400,
					'normal',
					1,
					'woff2',
				),
			).toBe('noto-sans-jp-japanese-400-normal-1.woff2');
		});
	});

	describe('variable filenames', () => {
		it('should generate wght-only variable filename', () => {
			expect(
				generateFontFilename('inter', 'latin', 'wght', 'normal', 0, 'woff2'),
			).toBe('inter-latin-wght-normal.woff2');
		});

		it('should generate full variable filename', () => {
			expect(
				generateFontFilename('inter', 'latin', 'full', 'italic', 0, 'woff2'),
			).toBe('inter-latin-full-italic.woff2');
		});

		it('should lowercase axis keys', () => {
			expect(
				generateFontFilename('inter', 'latin', 'WGHT', 'normal', 0, 'woff2'),
			).toBe('inter-latin-wght-normal.woff2');
		});
	});
});
