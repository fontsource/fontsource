import type { FontSummary } from './font-summary';

export const fontMatchAttributes = [
	'family',
	'displayName',
	'category',
] as const;

export interface FontMatch
	extends Pick<FontSummary, (typeof fontMatchAttributes)[number]> {
	objectID: string;
}

const normalizeSearchValue = (value: string) =>
	value.trim().toLowerCase().replace(/[_-]+/g, ' ');

const MAX_SEARCH_QUERY_LENGTH = 128;

export { MAX_SEARCH_QUERY_LENGTH, normalizeSearchValue };
