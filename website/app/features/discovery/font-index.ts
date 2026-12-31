import type { ListFamiliesResponse } from '@fontsource-utils/api';

import { getFontDisplayName } from '@/utils/font-summary';

type IndexFamily = Pick<
	ListFamiliesResponse[number],
	'id' | 'displayName' | 'family'
>;

export function indexFonts(families: IndexFamily[]) {
	const groups = new Map<string, { id: string; name: string }[]>();
	for (const family of families) {
		const name = getFontDisplayName(family);
		const first = name.trim().normalize('NFD')[0]?.toLowerCase();
		const key = /^[a-z]$/.test(first) ? first : 'other';
		const entries = groups.get(key) ?? [];
		entries.push({ id: family.id, name });
		groups.set(key, entries);
	}
	return groups;
}

export const indexLetters = (groups: ReturnType<typeof indexFonts>) =>
	[...groups.keys()].sort((a, b) => a.length - b.length || a.localeCompare(b));

export const indexPath = (letter: string) => `/font-index/${letter}`;
