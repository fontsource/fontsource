import * as css from '@ayuhito/unicode-set/css';
import { requiredDefinitions } from '@fontsource-utils/distribution';
import { languageCatalogSchema } from '@fontsource-utils/formats/family';
import {
	createLanguageMatcher,
	languageRequirements,
} from '@fontsource-utils/providers/languages';
import { expect, it } from 'vitest';

import languageData from '../../../registry/data/languages.json' with {
	type: 'json',
};
import offline from './submission-data.ts';

it('reports only languages supported by every source face', () => {
	const matchLanguages = createLanguageMatcher({
		en_Latn: { requiredCodepoints: [65, 66] },
		el_Grek: { requiredCodepoints: [913] },
		no_sample: {},
	});

	const both = { inspection: { unicodeRange: 'U+0041-0042, U+0391' } };
	const latin = { inspection: { unicodeRange: 'U+0041-0042' } };
	expect(matchLanguages([both, latin])).toEqual(['en_Latn']);
	expect(matchLanguages([both])).toEqual(['el_Grek', 'en_Latn']);
});

it('selects the same offline subsets at every language coverage threshold', () => {
	const catalog = languageCatalogSchema.parse(languageData);
	const full = createLanguageMatcher(catalog);
	const compact = createLanguageMatcher(offline.languages);
	const subsets = (languages: string[]) => [
		...requiredDefinitions({
			id: 'local-test',
			distribution: { characters: { type: 'all' } },
			provider: 'fontsource',
			classifications: ['serif'],
			languages,
		}),
	];
	for (const { id, required } of languageRequirements(catalog)) {
		const sources = [{ inspection: { unicodeRange: css.format(required) } }];
		expect(subsets(compact(sources)), id).toEqual(subsets(full(sources)));
	}
});
