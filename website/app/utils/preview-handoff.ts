import type { ListLanguagesResponse } from '@fontsource-utils/api';
import type { Location } from 'react-router';

import type { PreviewDraft } from '@/components/font-page/FamilyPreviewState';

export interface FamilyPreview {
	text: string;
	size: number;
	tracking: number;
	alignment: 'start' | 'center' | 'end';
	lineHeight: number;
	axes: Record<string, number>;
	features: Record<string, boolean>;
}

// The last chosen specimen stays in this tab, never in a URL or history entry.
interface SearchPreview {
	key: string;
	familyId: string;
	text?: string;
	language?: ListLanguagesResponse[number];
}

let search: SearchPreview | undefined;

export function rememberSearch(value: SearchPreview) {
	search = value;
}

export function readSearch(key: unknown, familyId: string) {
	return search?.key === key && search?.familyId === familyId
		? search
		: undefined;
}

// Linked family tabs share one draft, including a return to Preview followed by Back.
export function previewSessionKey({ key, state }: Location) {
	return import.meta.env.DEV && typeof state?.previewKey === 'string'
		? state.previewKey
		: key;
}

// History only gets a key. Keep recent drafts in memory while exploring companions.
interface CatalogPreview {
	key: string;
	familyId: string;
	sourceHash?: string;
	preview?: FamilyPreview;
	editor?: PreviewDraft;
	styleCSS?: string;
	selection?: string;
}

const drafts: CatalogPreview[] = [];
export function rememberPreview(value: CatalogPreview) {
	const previous = drafts.findIndex(
		(draft) => draft.key === value.key && draft.familyId === value.familyId,
	);
	if (previous >= 0) {
		drafts.splice(previous, 1);
	}
	drafts.unshift(value);
	if (drafts.length > (import.meta.env.DEV ? 20 : 1)) {
		drafts.pop();
	}
}

export function readPreview(key: unknown, familyId: string) {
	return drafts.find(
		(draft) => draft.key === key && draft.familyId === familyId,
	);
}
