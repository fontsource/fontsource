import type { ListRegistryLanguagesResponse } from '@fontsource-utils/api';

import {
	type CharacterCoverage,
	getCharacterCoverage,
	isLanguageSampleSupported,
	type RegistryFamily,
	selectRegistryFamilyLanguages,
} from '../registry';
import { sourceKey } from './source-key.server';

declare const __PREVIEW_COVERAGE__: Record<string, string | undefined>;
// Vite substitutes a large object literal. Share it across requests.
const coverageIndex = __PREVIEW_COVERAGE__;

type Language = ListRegistryLanguagesResponse[number];

export const withShortSample = (language: Language): Language =>
	language.sampleText?.long
		? { ...language, sampleText: { short: language.sampleText.short } }
		: language;

// About lists every family language but only renders a short specimen from
// the primary language or its non-Latin script fallback.
export function aboutLanguages(
	languages: ListRegistryLanguagesResponse,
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

export function previewLanguages(
	languages: ListRegistryLanguagesResponse,
	family: RegistryFamily,
	capabilities: CharacterCoverage,
	varyingRange = family.sources.length === 1
		? ''
		: coverageIndex[sourceKey(family.sources)],
) {
	const familyIds = new Set(family.languages);
	// Combined coverage can only rule specimens out. The active source still
	// has to cover the entire text before it appears in the picker.
	const base = getCharacterCoverage(capabilities);
	const varies = varyingRange
		? getCharacterCoverage({ unicodeRange: varyingRange })
		: undefined;
	const coverage =
		varyingRange === undefined ? undefined : varies ? base.union(varies) : base;

	return languages.filter((language) => {
		// A catalog filter can hand off a language even without a sample. Keep
		// primary and script fallback candidates in their original order too.
		if (familyIds.has(language.id) || language.id === family.primaryLanguage) {
			return true;
		}
		if (!language.sampleText) {
			return false;
		}
		if (
			!familyIds.size &&
			family.primaryScript !== 'Latn' &&
			language.script === family.primaryScript
		) {
			return true;
		}
		return !coverage || isLanguageSampleSupported(language, coverage);
	});
}
