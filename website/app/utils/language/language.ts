import type {
	GetRegistryFamilyResponse,
	GetRegistrySourceCapabilitiesResponse,
	ListRegistryLanguagesResponse,
} from '@fontsource-utils/api';

import { previewText } from '../preview-text';
import {
	createRegistryCodepointMatcher,
	getSupportedPreviewFallback,
	isRegistryTextSupported,
	type RegistryFamily,
} from '../registry';

export const getPreviewText = (subset: string) =>
	previewText.language.subsets[subset] ?? previewText.language.fallback;

type PreviewLanguage = ListRegistryLanguagesResponse[number];

export const getRecommendedPreviewLanguage = (
	font: Pick<
		GetRegistryFamilyResponse,
		'sampleText' | 'previewSubset' | 'primaryLanguage' | 'primaryScript'
	> & { languages?: string[] },
	languages: ListRegistryLanguagesResponse,
	accepts: (language: PreviewLanguage) => boolean = () => true,
) => {
	if (font.sampleText || font.previewSubset) {
		return undefined;
	}
	const hasSample = (language: PreviewLanguage) =>
		language.sampleText && accepts(language);
	const primary = languages.find(
		(language) => language.id === font.primaryLanguage && hasSample(language),
	);
	if (primary || !font.primaryScript || font.primaryScript === 'Latn') {
		return primary;
	}
	const candidates = languages.filter(
		(language) => language.script === font.primaryScript && hasSample(language),
	);
	// Older search records may omit membership. Don't guess between languages.
	return font.languages?.length
		? candidates.find((language) => font.languages?.includes(language.id))
		: candidates.length === 1
			? candidates[0]
			: undefined;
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
	languages: ListRegistryLanguagesResponse = [],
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
	return sample ?? (accepts(generic) ? generic : '');
};

export const getSupportedRegistryPreviewText = (
	font: Pick<
		RegistryFamily,
		| 'family'
		| 'languages'
		| 'primaryLanguage'
		| 'primaryScript'
		| 'previewContext'
		| 'previewSubset'
		| 'sampleText'
	> & { defSubset: string },
	length: 'short' | 'long',
	languages: ListRegistryLanguagesResponse,
	capabilities?: GetRegistrySourceCapabilitiesResponse,
) => {
	const supportsCodepoint =
		capabilities && createRegistryCodepointMatcher(capabilities);
	const sample = getRecommendedPreviewText(
		font,
		length,
		languages,
		(text) =>
			!supportsCodepoint ||
			Boolean(font.previewContext) ||
			isRegistryTextSupported(text, supportsCodepoint),
	);
	return sample || getSupportedPreviewFallback(font.family, capabilities);
};
