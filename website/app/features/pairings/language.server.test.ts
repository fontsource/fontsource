import { expect, it } from 'vitest';

import { preferredSample } from './language.server';

it('resolves browser preferences only against the selected family’s languages', () => {
	expect(
		preferredSample('en-US;q=0.6, fr-CA, *;q=0.1', ['en_Latn', 'fr_Latn']),
	).toBe('fr_Latn');
	expect(preferredSample('zh-TW, zh-CN;q=0.8', ['zh_Hans'])).toBe('zh-Hans');
	expect(preferredSample('en;q=0, *', ['en_Latn'])).toBeUndefined();
});
