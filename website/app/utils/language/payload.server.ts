import type { ListLanguagesResponse } from '@fontsource-utils/api';

import {
	type CharacterCoverage,
	type RegistryFamily,
	selectRegistryFamilyLanguages,
} from '../registry';
import { recommendationLanguages } from './language';
import { previewLanguages } from './preview';
import { sourceKey } from './source-key.server';
import { catalogTitle } from './specimens';

declare const __PREVIEW_COVERAGE__: Record<string, string | undefined>;
// Vite substitutes a large object literal. Share it across requests.
const coverageIndex = __PREVIEW_COVERAGE__;

type Language = ListLanguagesResponse[number];

export function catalogLanguage(language: Language): Language {
	const title = catalogTitle(language.id);
	return title
		? { ...language, sampleText: { short: title } }
		: withShortSample(language);
}

export const withShortSample = (language: Language): Language =>
	language.sampleText?.long
		? { ...language, sampleText: { short: language.sampleText.short } }
		: language;

// About lists every family language but only renders a short specimen from
// the primary language or its non-Latin script fallback.
export function aboutLanguages(
	languages: ListLanguagesResponse,
	family: RegistryFamily,
) {
	return selectRegistryFamilyLanguages(family, languages).map((language) => {
		if (!language.sampleText) {
			return language;
		}
		if (
			language.id === family.primaryLanguage ||
			(family.primaryScript !== 'Latn' &&
				language.script === family.primaryScript)
		) {
			return withShortSample(language);
		}
		const { sampleText: _sample, ...label } = language;
		return label;
	});
}

function varyingCoverage(family: RegistryFamily) {
	return family.sources.length === 1
		? ''
		: coverageIndex[sourceKey(family.sources)];
}

export function previewLanguagePayload(
	languages: ListLanguagesResponse,
	family: RegistryFamily,
	capabilities: CharacterCoverage,
) {
	const varyingRange = varyingCoverage(family);
	// Skip preparing a large menu on the server. Unknown source coverage
	// can also leave hundreds of options even for a small family.
	const inlineLimit = 50;
	if (family.languages.length <= inlineLimit) {
		const menu = previewLanguages(
			languages,
			family,
			capabilities,
			varyingRange,
		);
		if (menu.length <= inlineLimit) {
			return { languages: menu };
		}
	}
	return {
		languages: previewLanguages(
			recommendationLanguages(languages, family),
			family,
			capabilities,
			varyingRange,
		),
		languageCatalog: { varyingRange },
	};
}
