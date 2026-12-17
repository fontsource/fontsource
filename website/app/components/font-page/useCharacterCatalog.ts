import type { GetRegistryFamilySymbolsResponse } from '@fontsource-utils/api';
import { useDeferredValue, useMemo, useState } from 'react';

import { formatFontLabel } from '@/utils/font-labels';
import {
	type CharacterCoverage,
	createRegistryCodepointMatcher,
	formatCodepoint,
	getRegistryCharacterGroups,
	getUnicodeCharacter,
} from '@/utils/registry';
import { normalizeSearchValue } from '@/utils/search';
import {
	createSymbolSearch,
	getSymbolSearchKey,
	searchSymbolCatalog,
	symbolSearchSeparator,
} from '@/utils/symbol-search';

const registryCharacterGroupLabels = [
	{ label: 'All', value: 'all' },
	{ label: 'Letters', value: 'letters' },
	{ label: 'Marks', value: 'marks' },
	{ label: 'Numbers', value: 'numbers' },
	{ label: 'Punctuation', value: 'punctuation' },
	{ label: 'Symbols', value: 'symbols' },
] as const;

const symbolCategoryLabels: Record<string, string> = {
	action: 'Actions',
	alert: 'Alerts',
	av: 'Audio & video',
	communication: 'Communication',
	content: 'Content',
	device: 'Devices',
	editor: 'Editing',
	file: 'Files',
	hardware: 'Hardware',
	home: 'Home',
	image: 'Images',
	maps: 'Maps',
	navigation: 'Navigation',
	notification: 'Notifications',
	places: 'Places',
	search: 'Search',
	social: 'Social',
	symbols: 'Symbols',
	toggle: 'Toggles',
};

const getSymbolCategoryValue = (category: string) => `category:${category}`;
const getSymbolCategoryLabel = (category: string) =>
	symbolCategoryLabels[category] ?? formatFontLabel(category);

const characterGroupNouns: Record<string, [singular: string, plural: string]> =
	{
		all: ['character', 'characters'],
		letters: ['letter', 'letters'],
		marks: ['mark', 'marks'],
		numbers: ['number', 'numbers'],
		punctuation: ['punctuation mark', 'punctuation marks'],
		symbols: ['symbol', 'symbols'],
	};

const getResultNoun = (
	group: string,
	count: number,
	isSymbolCatalog: boolean,
	isSearching: boolean,
) => {
	if (isSearching) {
		const noun = isSymbolCatalog ? 'symbol' : 'character';
		return `matching ${count === 1 ? noun : `${noun}s`}`;
	}

	const nouns = isSymbolCatalog
		? (['symbol', 'symbols'] as const)
		: (characterGroupNouns[group] ?? characterGroupNouns.all);
	const noun = nouns?.[count === 1 ? 0 : 1] ?? 'characters';
	return noun;
};

export const getCodePoints = (characters: string) =>
	Array.from(characters, (character) =>
		formatCodepoint(character.codePointAt(0) ?? 0),
	).join(' ');

export const isCombiningMark = (character: string) =>
	/^\p{M}+$/u.test(character);

const getDisplayCharacter = (character?: string) =>
	character && isCombiningMark(character) ? `◌${character}` : character;

export const getSymbolName = (value: string) =>
	value.split(symbolSearchSeparator, 1)[0] ?? value;
export const getSymbolCodepoint = (value: string) => {
	const separatorIndex = value.lastIndexOf(symbolSearchSeparator);
	if (separatorIndex === -1) {
		return undefined;
	}
	const codepoint = Number(
		value.slice(separatorIndex + symbolSearchSeparator.length),
	);
	return getUnicodeCharacter(codepoint) ? codepoint : undefined;
};
export const isSymbolKey = (value: string) =>
	value.includes(symbolSearchSeparator);
export const getSymbolDisplayValue = (
	value: string,
	useNameLigature: boolean,
) => {
	if (!isSymbolKey(value)) {
		return getDisplayCharacter(value) ?? value;
	}
	if (useNameLigature) {
		return getSymbolName(value);
	}
	const codepoint = getSymbolCodepoint(value);
	return codepoint === undefined
		? getSymbolName(value)
		: (getUnicodeCharacter(codepoint) ?? getSymbolName(value));
};

const emptyCharacterGroups = {
	all: [],
	letters: [],
	marks: [],
	numbers: [],
	punctuation: [],
	symbols: [],
} as const;

export function useCharacterCatalog(
	capabilities: CharacterCoverage,
	symbols: GetRegistryFamilySymbolsResponse | undefined,
	mounted: boolean,
) {
	const supportsCodepoint = useMemo(
		() => createRegistryCodepointMatcher(capabilities),
		[capabilities],
	);

	const catalog = useMemo(() => {
		const mappedSymbols = symbols?.filter((symbol) =>
			supportsCodepoint(symbol.codepoint),
		);
		if (!mappedSymbols?.length) {
			return;
		}

		const all: string[] = [];
		const groups: Record<string, string[]> = { all };
		const labels: { label: string; value: string }[] = [];
		for (const symbol of mappedSymbols) {
			const key = getSymbolSearchKey(symbol);
			all.push(key);
			for (const category of new Set(symbol.categories)) {
				const value = getSymbolCategoryValue(category);
				if (!groups[value]) {
					groups[value] = [];
					labels.push({ label: getSymbolCategoryLabel(category), value });
				}
				groups[value].push(key);
			}
		}
		labels.sort((a, b) => a.label.localeCompare(b.label));
		labels.unshift({ label: 'All categories', value: 'all' });
		return { groups, labels, search: createSymbolSearch(mappedSymbols) };
	}, [symbols, supportsCodepoint]);

	const hasCatalogEntries = Boolean(catalog);
	const symbolSearch = catalog?.search;
	// Unicode categories can differ across runtimes. Resolve after hydration.
	const characterGroups = useMemo(
		() =>
			mounted && !catalog
				? getRegistryCharacterGroups(capabilities)
				: undefined,
		[mounted, catalog, capabilities],
	);
	const explorerGroups: Record<string, readonly string[]> =
		catalog?.groups ?? characterGroups ?? emptyCharacterGroups;
	const groupLabels =
		catalog?.labels ??
		registryCharacterGroupLabels.filter(
			(item) => (explorerGroups[item.value]?.length ?? 0) > 0,
		);
	const defaultGroup = 'all';
	const [group, setGroup] = useState(defaultGroup);
	const activeGroup = groupLabels.some((item) => item.value === group)
		? group
		: defaultGroup;
	const [query, setQuery] = useState('');
	const deferredQuery = useDeferredValue(query);
	const matchingCharacters = useMemo(() => {
		const normalized = normalizeSearchValue(deferredQuery);
		const activeCharacters = explorerGroups[activeGroup] ?? [];
		if (!normalized) {
			return activeCharacters;
		}
		if (symbolSearch) {
			const matches = searchSymbolCatalog(symbolSearch, deferredQuery);
			if (activeGroup === 'all') {
				return matches;
			}
			// Filter the ranked results, not the category, to preserve search order.
			const categoryKeys = new Set(activeCharacters);
			return matches.filter((entry) => categoryKeys.has(entry));
		}

		return activeCharacters.filter(
			(character) =>
				normalizeSearchValue(
					getDisplayCharacter(character) ?? character,
				).includes(normalized) ||
				getCodePoints(character).toLowerCase().includes(normalized),
		);
	}, [deferredQuery, explorerGroups, activeGroup, symbolSearch]);
	const resultNoun = getResultNoun(
		activeGroup,
		matchingCharacters.length,
		hasCatalogEntries,
		Boolean(deferredQuery),
	);
	const resultSummary =
		matchingCharacters.length === 0
			? deferredQuery
				? `No matching ${hasCatalogEntries ? 'symbols' : 'characters'}`
				: `No mapped ${hasCatalogEntries ? 'symbols' : 'characters'}`
			: `${matchingCharacters.length.toLocaleString('en')} ${resultNoun}`;

	return {
		matchingCharacters,
		resultSummary,
		hasCatalogEntries,
		loading: !characterGroups && !catalog,
		explorerGroups,
		groupLabels,
		activeGroup,
		setGroup,
		query,
		setQuery,
	};
}
