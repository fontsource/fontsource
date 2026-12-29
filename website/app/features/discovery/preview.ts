import type { ListRegistryLanguagesResponse } from '@fontsource-utils/api';

import type { FontSummary } from '@/utils/font-summary';
import { getRecommendedPreviewText } from '@/utils/language/language';
import { previewText } from '@/utils/preview-text';
import { automaticPreview, type PreviewIndex } from './automatic-preview';
import type { SearchObject } from './observables';

type Language = ListRegistryLanguagesResponse[number];

// Storybook renders placeholders without the catalog build data.
declare const __CATALOG_PREVIEWS__: PreviewIndex;
const previews =
	typeof __CATALOG_PREVIEWS__ === 'undefined'
		? undefined
		: __CATALOG_PREVIEWS__;

export function cardPreview(
	font: FontSummary,
	preview: ReturnType<typeof catalogPreview>,
	languages: Language[],
) {
	if (preview.text && !preview.languageId) {
		return { previewText: preview.text, hasSelectedText: true };
	}

	// Prefer the font's own sample over a discovery page's subset fallback.
	const usesRecommended =
		preview.subsetText === previewText.language.fallback ||
		font.sampleText ||
		font.previewSubset ||
		font.primaryLanguage ||
		font.defSubset !== 'latin' ||
		font.category === 'icons' ||
		font.category === 'other';

	const selected =
		preview.text ?? (usesRecommended ? undefined : preview.subsetText);
	const sample =
		selected ?? getRecommendedPreviewText(font, 'short', languages);
	return {
		previewText: automaticPreview(font, sample, previews),
		hasSelectedText: Boolean(selected),
	};
}

export const selectedLanguages = (
	languages: ListRegistryLanguagesResponse,
	ids: string[] = [],
) =>
	ids
		.map((id) => languages.find((language) => language.id === id))
		.filter((language) => language !== undefined);

export function catalogPreview(
	preview: SearchObject['preview'],
	languages: Language[],
) {
	const language =
		languages.length === 1
			? languages[0]
			: languages.find(({ sampleText }) => sampleText?.short);
	return {
		text: preview.customValue || language?.sampleText?.short,
		languageId: preview.customValue ? undefined : language?.id,
		subsetText: languages.length ? undefined : preview.subsetText,
	};
}
