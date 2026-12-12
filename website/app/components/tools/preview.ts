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
