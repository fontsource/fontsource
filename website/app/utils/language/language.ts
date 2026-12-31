import type {
	GetFamilyResponse,
	GetSourceCapabilitiesResponse,
	ListLanguagesResponse,
} from '@fontsource-utils/api';

import { getFontDisplayName } from '@/utils/font-summary';
import { previewText } from '../preview-text';
import {
	getCharacterCoverage,
	getSupportedPreviewFallback,
	isRegistryTextSupported,
	type RegistryFamily,
} from '../registry';

export const getPreviewText = (subset: string) =>
	previewText.language.subsets[subset] ?? previewText.language.fallback;

type PreviewLanguage = ListLanguagesResponse[number] & {
	selectionOnly?: boolean;
};

// Keep every candidate that can be recommended for either sample length
// or a different active source, in registry order.
export function recommendationLanguages(
	languages: ListLanguagesResponse,
	font: Pick<RegistryFamily, 'primaryLanguage' | 'primaryScript'>,
) {
	return languages.filter(
		({ id, script }) =>
			id === font.primaryLanguage ||
			id === 'en_Latn' ||
			(font.primaryScript !== 'Latn' && script === font.primaryScript),
	);
}

export const getRecommendedPreviewLanguage = (
	font: Pick<
		GetFamilyResponse,
		'sampleText' | 'previewSubset' | 'primaryLanguage' | 'primaryScript'
	> & { languages?: string[] },
	languages: PreviewLanguage[],
	accepts: (language: PreviewLanguage) => boolean = () => true,
) => {
	if (font.sampleText || font.previewSubset) {
		return undefined;
	}
	const hasSample = (language: PreviewLanguage) =>
		!language.selectionOnly && language.sampleText && accepts(language);
	const primary = font.primaryLanguage
		? languages.find(
				(language) =>
					language.id === font.primaryLanguage && hasSample(language),
			)
		: undefined;
	if (primary || !font.primaryScript || font.primaryScript === 'Latn') {
		return primary;
	}
	const candidates = languages.filter(
		(language) =>
			language.script === font.primaryScript &&
			hasSample(language) &&
			(!font.languages?.length || font.languages.includes(language.id)),
	);
	// Older search records may omit membership. Don't guess between languages.
	if (!font.languages?.length) {
		return candidates.length === 1 ? candidates[0] : undefined;
	}
	if (candidates.length < 2) {
		return candidates[0];
	}
	const preferred = new Intl.Locale(`und-${font.primaryScript}`).maximize()
		.language;
	return (
		candidates.find(
			(language) => language.id === `${preferred}_${font.primaryScript}`,
		) ?? candidates[0]
	);
};

export const getRecommendedPreviewText = (
	font: {
		sampleText?: { short: string; long?: string };
		previewSubset?: string;
		primaryLanguage?: string;
		primaryScript?: string;
		defSubset: string;
		languages?: string[];
	},
	length: 'short' | 'long' = 'short',
	languages: ListLanguagesResponse = [],
	accepts: (text: string) => boolean = () => true,
) => {
	const pick = (sample?: PreviewLanguage['sampleText']) =>
		[length === 'long' ? sample?.long : undefined, sample?.short]
			.map((text) => text?.trim())
			.find((text) => text && accepts(text));
	const sample =
		pick(font.sampleText) ??
		pick(
			getRecommendedPreviewLanguage(
				{ ...font, sampleText: undefined },
				languages,
				(language) => Boolean(pick(language.sampleText)),
			)?.sampleText,
		);
	const generic = getPreviewText(font.previewSubset ?? font.defSubset);
	// Only family pages have membership and distinct English specimens.
	if (
		!sample &&
		!font.previewSubset &&
		!font.sampleText &&
		!font.primaryLanguage &&
		generic === previewText.language.fallback &&
		font.languages?.includes('en_Latn')
	) {
		const english = pick(
			languages.find((language) => language.id === 'en_Latn')?.sampleText,
		);
		if (english) {
			return english;
		}
	}
	return sample ?? (accepts(generic) ? generic : '');
};

export const getSupportedRegistryPreviewText = (
	font: Pick<
		RegistryFamily,
		| 'displayName'
		| 'family'
		| 'languages'
		| 'primaryLanguage'
		| 'primaryScript'
		| 'previewContext'
		| 'previewSubset'
		| 'sampleText'
	> & { defSubset: string },
	length: 'short' | 'long',
	languages: ListLanguagesResponse,
	capabilities?: GetSourceCapabilitiesResponse,
) => {
	const coverage = capabilities && getCharacterCoverage(capabilities);
	const sample = getRecommendedPreviewText(
		font,
		length,
		languages,
		(text) =>
			!coverage ||
			Boolean(font.previewContext) ||
			isRegistryTextSupported(text, coverage),
	);
	return (
		sample || getSupportedPreviewFallback(getFontDisplayName(font), coverage)
	);
};
