import type { DirectoryEntry } from './discovery';
import { matchRank, searchTerm } from './search';

const normalize = (value: string) =>
	searchTerm(value)
		.replace(/['’ʽ]/gu, '')
		.replace(/[()（）,，]+/gu, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const directoryQuery = (value: string) =>
	normalize(value)
		.split(' ')
		.filter((word) => word !== 'font' && word !== 'fonts')
		.join(' ');

export function searchDirectory(
	pages: DirectoryEntry[],
	value: string,
	filters: DirectoryEntry[] = [],
) {
	const query = directoryQuery(value);
	if (!query) {
		return { matches: pages, filtered: false };
	}
	const words = query.split(' ');
	// Treat a pasted ID like zh_Hant as a selection, not two partial words.
	if (words.length > 1) {
		const byId = (page: DirectoryEntry) =>
			page.languageId && searchTerm(page.languageId) === query;
		const selection = pages.find(byId) ?? filters.find(byId);
		if (selection) {
			return { matches: [selection], filtered: true };
		}
	}
	const rank = (terms: string[]) => {
		const direct = matchRank(terms, query);
		if (direct !== -1) {
			return direct;
		}
		// Combine words across the label and its group, in either order.
		return words.length > 1 &&
			words.every((word) => terms.some((term) => term.includes(word)))
			? 3
			: -1;
	};
	const variantRank = 2;
	const ranked = (entries: DirectoryEntry[]) =>
		entries
			.map((page) => {
				const label = normalize(page.label);
				if (label === query) {
					return { page, rank: 0 };
				}
				const terms = [label, ...page.terms.map(normalize)];
				if (
					terms.includes(query) ||
					page.languageId?.toLowerCase().split('_').includes(query)
				) {
					return { page, rank: 1 };
				}
				// Keep other writing systems, e.g. Punjabi (Arabic), alongside Punjabi.
				if (label.startsWith(`${query} `)) {
					return { page, rank: variantRank };
				}
				const primary = rank([label]);
				if (primary !== -1) {
					return { page, rank: variantRank + primary };
				}
				const secondary = rank(terms);
				if (secondary !== -1) {
					return { page, rank: 5 + secondary };
				}
				// “Bangla” is both a name for Bengali and the script used by Assamese.
				if (page.script && rank([...terms, normalize(page.script)]) !== -1) {
					return { page, rank: 9 };
				}
				return { page, rank: -1 };
			})
			.filter(({ rank }) => rank !== -1)
			.sort(
				(a, b) => a.rank - b.rank || a.page.label.localeCompare(b.page.label),
			);
	const results = ranked(pages);
	// Only suggest partial filter matches if there are no landing pages.
	const suggestions = ranked(filters).filter(
		({ rank }) => !results.length || rank <= variantRank,
	);
	const matches = [...results, ...suggestions.slice(0, 12)]
		.sort((a, b) => a.rank - b.rank)
		.map(({ page }) => page);
	return { matches, filtered: true, truncated: suggestions.length > 12 };
}
