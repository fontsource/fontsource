import type { ListLanguagesResponse } from '@fontsource-utils/api';

import type { FontPreview } from '../font-summary';
import { previewText } from '../preview-text';
import { selectPreviewText } from './language';

export const getPreviewText = (subset: string) =>
	previewText.language.subsets[subset] ?? previewText.language.fallback;

export const getFamilySubsetText = (
	font: Pick<FontPreview, 'previewSubset'>,
	defSubset: string,
) => getPreviewText(font.previewSubset ?? defSubset);

export const getRecommendedPreviewText = (
	font: FontPreview & { languages?: string[]; defSubset: string },
	languages: ListLanguagesResponse = [],
) =>
	selectPreviewText(
		font,
		getFamilySubsetText(font, font.defSubset),
		'short',
		languages,
	);
