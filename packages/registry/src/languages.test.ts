import { expect, it } from 'vitest';

import { languageCatalogSchema } from './families/schema.ts';
import { createLanguageMatcher } from './languages.ts';

it('reports only languages supported by every source face', () => {
	const matchLanguages = createLanguageMatcher(
		languageCatalogSchema.parse({
			en_Latn: {
				language: 'en',
				script: 'Latn',
				name: 'English',
				requiredCodepoints: [65, 66],
			},
			el_Grek: {
				language: 'el',
				script: 'Grek',
				name: 'Greek',
				requiredCodepoints: [913],
			},
		}),
	);

	const both = { inspection: { unicodeRange: 'U+0041-0042, U+0391' } };
	const latin = { inspection: { unicodeRange: 'U+0041-0042' } };
	expect(matchLanguages([both, latin])).toEqual(['en_Latn']);
	expect(matchLanguages([both])).toEqual(['el_Grek', 'en_Latn']);
});
