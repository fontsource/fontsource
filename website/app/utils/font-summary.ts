import type { RegistryFamily } from '@/utils/registry';

type FontPreview = Pick<
	RegistryFamily,
	| 'sampleText'
	| 'previewSubset'
	| 'previewContext'
	| 'primaryLanguage'
	| 'primaryScript'
>;

interface FontSummary extends FontPreview {
	id: string;
	languages?: RegistryFamily['languages'];
	family: string;
	displayName?: string;
	defSubset: string;
	category: string;
	variable: boolean;
}

// Labels may follow the designer’s styling. CSS must keep the package family.
export const getFontDisplayName = (
	font: Pick<FontSummary, 'family' | 'displayName'>,
	registry: Pick<RegistryFamily, 'displayName'> = font,
) => registry.displayName ?? font.family;

export type FontCardSummary = Omit<FontSummary, 'defSubset' | 'category'>;
export type { FontPreview, FontSummary };
