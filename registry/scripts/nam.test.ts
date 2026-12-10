import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { readEmojiDefinitions } from './google-emoji.ts';
import { codepointsToRanges, parseNam, parseSlices } from './nam.ts';

const fixture = (directory: string, filename: string): Promise<string> =>
	readFile(
		resolve(
			import.meta.dirname,
			'../../packages/core/tests/fixtures',
			directory,
			filename,
		),
		'utf8',
	);

it('keeps legacy text coverage in the standalone emoji import, not its web slices', async () => {
	const definitions = await readEmojiDefinitions(
		resolve(import.meta.dirname, '../data/google-web'),
	);
	const covers = (id: string, cp: number) =>
		definitions
			.get(id)
			?.ranges.some(
				([lo, hi]) =>
					Number.parseInt(lo, 16) <= cp && cp <= Number.parseInt(hi, 16),
			);
	expect(covers('kablammo-emoji', 0x0102)).toBe(true); // Ă in the v5 standalone font
	expect(covers('kablammo-emoji-web', 0x0102)).toBe(false);
});

describe('NAM normalization', () => {
	it('normalizes machine-readable NAM files into minimal ranges', async () => {
		const codepoints = parseNam(
			await fixture('nam-files', 'latin_unique-glyphs.nam'),
		);
		const ranges = codepointsToRanges(codepoints);

		expect(codepoints.length).toBeGreaterThan(100);
		expect(ranges[0]).toEqual(['0', '0']);
		expect(ranges.length).toBeLessThan(codepoints.length);
	});

	it('keeps Google slice priority and rejects invalid Unicode scalars', async () => {
		const slices = parseSlices(await fixture('slices', 'japanese_default.txt'));
		expect(slices).toHaveLength(120);
		expect(slices[0]?.length).toBeGreaterThan(0);
		expect(() => parseNam('0xD800 SURROGATE')).toThrow(
			'Invalid Unicode scalar',
		);
	});
});
