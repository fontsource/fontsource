import { describe, expect, it } from 'vitest';

import { getFontSummaries } from './font-summary.server';

const metadata = { family: 'Example', category: 'sans-serif' } as const;

describe('font summaries', () => {
	it('keeps search concise and previews up to three complete sentences', () => {
		expect(
			getFontSummaries(
				metadata,
				'An **uppercase** font inspired by [U.S. currency](https://example.com). It has sharp corners. Try it in headlines! More history follows.',
			),
		).toEqual({
			meta: 'An uppercase font inspired by U.S. currency.',
			preview:
				'An uppercase font inspired by U.S. currency. It has sharp corners. Try it in headlines!',
		});
	});

	it('keeps a long opening that fits the preview but not the metadata', () => {
		const opening = `A ${'long '.repeat(58)}history.`;
		expect(
			getFontSummaries(metadata, `${opening} More follows.`, 'A Designer'),
		).toEqual({
			meta: 'Example is a sans-serif font by A Designer.',
			preview: opening,
		});
	});

	it('uses prose after a foundry credit and leaves source links on About', () => {
		expect(
			getFontSummaries(
				metadata,
				'**Foundry: [Studio](https://example.com)**\n\nA slab serif. See [example.com/fonts](https://example.com/fonts).',
			),
		).toEqual({
			meta: 'Foundry: Studio.',
			preview: 'A slab serif.',
		});
	});

	it('does not count initials or abbreviated titles as sentence endings', () => {
		const opening =
			'Designed in St. Petersburg. Dr. John Fell inspired it. Edwin W. Shaar added a lowercase for Czarin.';
		expect(getFontSummaries(metadata, `${opening} More follows.`).preview).toBe(
			opening,
		);
	});

	it('stops before a list introduction', () => {
		expect(
			getFontSummaries(
				metadata,
				'A serif. It comes in two styles:\n\n- Regular\n- Italic',
			).preview,
		).toBe('A serif.');
	});

	it('uses structured facts for missing or oversized prose and omits long credits', () => {
		const fallback = 'Example is a sans-serif font.';
		expect(getFontSummaries(metadata)).toEqual({
			meta: fallback,
			preview: fallback,
		});
		expect(
			getFontSummaries(
				metadata,
				`A ${'long story '.repeat(30)}.`,
				'Designer, '.repeat(30),
			),
		).toEqual({ meta: fallback, preview: fallback });
	});
});
