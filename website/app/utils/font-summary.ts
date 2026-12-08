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
	defSubset: string;
	category: string;
	variable: boolean;
}

export type { FontPreview, FontSummary };
