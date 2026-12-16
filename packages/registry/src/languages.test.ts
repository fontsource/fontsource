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

	expect(matchLanguages([[[65, 66], 913], [[65, 66]]])).toEqual(['en_Latn']);
	expect(matchLanguages([[[65, 66], 913]])).toEqual(['el_Grek', 'en_Latn']);
});
