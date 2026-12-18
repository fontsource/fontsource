import type { ListRegistryLanguagesResponse } from '@fontsource-utils/api';

import generated from '../../generated/specimens.json';
import { previewText } from '../preview-text';
import {
	type CharacterCoverage,
	getCharacterCoverage,
	isLanguageSampleSupported,
	isRegistryTextSupported,
	type RegistryFamily,
	selectRegistryFamilyLanguages,
} from '../registry';
import { sourceKey } from './source-key.server';

declare const __PREVIEW_COVERAGE__: Record<string, string | undefined>;
// Vite substitutes a large object literal. Share it across requests.
const coverageIndex = __PREVIEW_COVERAGE__;

type Language = ListRegistryLanguagesResponse[number];
const specimens: Record<string, { title?: string; paragraph?: string }> =
	generated;

export function catalogLanguage(language: Language): Language {
	const title =
		language.id === 'en_Latn'
			? previewText.language.fallback
			: specimens[language.id]?.title;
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

	const filtered = languages.filter((language) => {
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
	if (!coverage) {
		return filtered;
	}

	// Replacements must work on every source, not just the initial weight.
	const common = varies ? base.difference(varies) : base;
	return filtered.map((language) => {
		const specimen = specimens[language.id];
		if (!specimen) {
			return language;
		}
		const member = familyIds.has(language.id);
		// Some English fonts lack the comma or full stop in the Latin pangram.
		const title = member
			? [
					language.id === 'en_Latn' ? previewText.language.fallback : undefined,
					specimen.title,
				].find((text) => text && isRegistryTextSupported(text, common))
			: undefined;
		const short = title ?? language.sampleText?.short;
		if (!short) {
			return language;
		}
		const recommended =
			language.id === 'en_Latn' ||
			language.id === family.primaryLanguage ||
			(member &&
				language.script !== 'Latn' &&
				language.script === family.primaryScript);
		const paragraph =
			(title || recommended) &&
			specimen.paragraph &&
			isRegistryTextSupported(specimen.paragraph, common)
				? specimen.paragraph
				: undefined;
		if (!title && !paragraph) {
			return language;
		}
		return {
			...language,
			// Search only recommends languages with a registry sample.
			...(!language.sampleText && { selectionOnly: true }),
			sampleText: { short, long: paragraph ?? language.sampleText?.long },
		};
	});
}
