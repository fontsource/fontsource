import { readFileSync } from 'node:fs';

import {
	buildFont,
	createFontContext,
	inspectFont,
} from '@fontsource-utils/core';
import { describe, expect, it } from 'vitest';

import { createRegistryCodepointMatcher } from '@/utils/registry';
import { resolveCharacters } from './characters';

describe('optimizer character selection', () => {
	it('builds a smaller font from exact text with matching CSS', async () => {
		const ctx = createFontContext();
		try {
			const source = new Uint8Array(
				readFileSync(
					new URL(
						'../../../../packages/core/tests/fixtures/fonts/abel-latin-400-normal.woff2',
						import.meta.url,
					),
				),
			);
			const { characters } = await resolveCharacters({
				mode: 'text',
				subsets: [],
				text: 'Abba é',
			});
			const result = await buildFont(ctx, {
				family: 'Abel',
				targets: [{ type: 'static', source, weight: 400, style: 'normal' }],
				characters,
				formats: ['woff2'],
			});
			expect(result.fonts).toHaveLength(1);
			const font = result.fonts[0];
			expect(font.content.length).toBeLessThan(source.length);
			const supports = createRegistryCodepointMatcher(
				await inspectFont(ctx, font.content),
			);
			for (const character of 'Abba é') {
				expect(supports(character.codePointAt(0) ?? 0)).toBe(true);
			}
			expect(supports(90)).toBe(false);
			expect(
				result.css.find((file) => file.filename === 'index.css')?.content,
			).toContain(font.filename);
		} finally {
			ctx.destroy();
		}
	});

	it('combines character sets without repeating shared characters', async () => {
		const { codepoints } = await resolveCharacters({
			mode: 'subsets',
			subsets: ['latin', 'greek'],
			text: '',
		});
		expect(codepoints).toContain(0x41);
		expect(codepoints).toContain(0x391);
		expect(new Set(codepoints).size).toBe(codepoints.length);
	});

	it('retains supplementary and combining characters and rejects empty selections', async () => {
		expect(
			(
				await resolveCharacters({
					mode: 'text',
					subsets: [],
					text: 'A😀e\u0301A\r\n\t',
				})
			).codepoints,
		).toEqual([65, 101, 769, 0x1f600]);
		await expect(
			resolveCharacters({ mode: 'text', subsets: [], text: ' \n' }),
		).rejects.toThrow('Enter the text');
		await expect(
			resolveCharacters({ mode: 'subsets', subsets: [], text: '' }),
		).rejects.toThrow('Choose at least one');
		expect(
			(await resolveCharacters({ mode: 'all', subsets: [], text: '' }))
				.characters,
		).toBe('all');
	});
});
