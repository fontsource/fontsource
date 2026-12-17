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
let search: { key: string; familyId: string; text?: string } | undefined;

export function rememberSearch(key: string, familyId: string, text?: string) {
	search = { key, familyId, text };
}

export function readSearch(key: unknown, familyId: string) {
	return search && search.key === key && search.familyId === familyId
		? search.text
		: undefined;
}

// Retain just the most recent catalog edit in this tab. History only gets a key.
interface CatalogPreview {
	key: string;
	familyId: string;
	sourceHash: string;
	preview?: FamilyPreview;
	styleCSS?: string;
	selection?: string;
}

let draft: CatalogPreview | undefined;
export function rememberPreview(value: CatalogPreview) {
	draft = value;
}

export function readPreview(key: unknown, familyId: string) {
	return draft && draft.key === key && draft.familyId === familyId
		? draft
		: undefined;
}
