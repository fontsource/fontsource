import generated from '../../generated/specimens.json';
import { previewText } from '../preview-text.ts';

export const specimens: Record<string, { title?: string; paragraph?: string }> =
	generated;
export const englishTitle = generated.en_Latn.title;

// The catalog uses the pangram first and reserves the English title for fallback.
export const catalogTitle = (id: string) =>
	id === 'en_Latn' ? previewText.language.fallback : specimens[id]?.title;
