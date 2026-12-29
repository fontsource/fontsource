import * as css from '@ayuhito/unicode-set/css';
import { expect, it } from 'vitest';

import { discoveryFallback } from './preview-coverage.ts';

it('shows mapped symbols across character groups, including supplementary private use', () => {
	const font = { family: 'Symbols', languages: [], primaryScript: 'Zsym' };
	const coverage = css.parse('U+0020, U+0030, U+200B, U+E801, U+100002');
	expect(discoveryFallback(font, coverage)).toBe('0\uE801\u{100002}');
});

it('uses the English title only when the font can render it', () => {
	const font = { family: 'Demo', languages: ['en_Latn'] };
	expect(discoveryFallback(font, css.parse('U+0020-007E'))).toBeUndefined();
	expect(discoveryFallback(font, css.parse('U+0041-007A'))).toBe(
		'The North Wind and the Sun',
	);
	expect(discoveryFallback(font, css.parse('U+0041-0043'))).toBe('ABC');
});
