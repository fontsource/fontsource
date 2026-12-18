import type { ListRegistryLanguagesResponse } from '@fontsource-utils/api';
import { useMemo, useState } from 'react';

import { normalizeSearchValue } from '@/utils/search';
import { DropdownList } from './Dropdown';

interface LanguagePickerProps {
	languages: ListRegistryLanguagesResponse;
	selected: string[];
	refine: (value: string) => void;
	subsets?: { label: string; value: string; isRefined: boolean }[];
	preview?: { label: string; primaryLanguage?: string };
}

// Broadly by speaker population, with distinct writing systems near the top.
// The menu scrolls; suggestions don't need to fit in the first six rows.
const startingLanguages = [
	'en_Latn',
	'zh_Hans',
	'hi_Deva',
	'es_Latn',
	'ar_Arab',
	'fr_Latn',
	'ja_Jpan',
	'ko_Kore',
	'zh_Hant',
	'bn_Beng',
	'pt_Latn',
	'id_Latn',
	'ur_Arab',
	'ru_Cyrl',
	'de_Latn',
	'mr_Deva',
	'vi_Latn',
	'te_Telu',
	'tr_Latn',
	'ta_Taml',
	'fa_Arab',
	'th_Thai',
	'it_Latn',
	'pl_Latn',
];

const collator = new Intl.Collator('en');

// Accept unaccented Latin input without stripping marks in other scripts.
const searchTerm = (text: string) =>
	normalizeSearchValue(text)
		.normalize('NFD')
		.replace(/(\p{Script=Latin})\p{M}+/gu, '$1')
		.normalize('NFC');

function matchRank(terms: string[], query: string) {
	if (terms.includes(query)) {
		return 0;
	}
	if (terms.some((term) => term.startsWith(query))) {
		return 1;
	}
	return terms.some((term) => term.includes(query)) ? 2 : -1;
}

export function LanguagePicker({
	languages,
	selected,
	refine,
	subsets = [],
	preview,
}: LanguagePickerProps) {
	const [search, setSearch] = useState('');
	const [expanded, setExpanded] = useState(false);
	const query = searchTerm(search);
	// Keep the same rows under the pointer while checking several suggestions.
	const [pinned, setPinned] = useState<string[]>();
	const options = useMemo(
		() =>
			languages
				.map((language) => {
					const { id, name, preferredName } = language;
					const autonym =
						language.autonym ??
						(startingLanguages.includes(id)
							? new Intl.DisplayNames(language.language, {
									type: 'language',
									fallback: 'none',
								}).of(language.language)
							: undefined);
					const label = preferredName ?? name;
					return {
						value: id,
						label,
						native: autonym !== label ? autonym : undefined,
						lang: `${language.language}-${language.script}`,
						terms: [name, preferredName, autonym, id].map((term) =>
							searchTerm(term ?? ''),
						),
					};
				})
				.sort((a, b) => collator.compare(a.label, b.label)),
		[languages],
	);
	const byId = useMemo(
		() => new Map(options.map((item) => [item.value, item])),
		[options],
	);
	const chosen = options.filter((item) => selected.includes(item.value));
	const count = subsets.length + chosen.length;
	const label =
		count > 1
			? `${count} ${subsets.length ? 'selected' : 'languages'}`
			: (subsets[0]?.label ?? chosen[0]?.label ?? 'All languages');
	const initial = pinned ?? selected;
	const suggestions: typeof options = [];
	const canBrowse = options.length > 8;
	const showSuggestions = canBrowse && !expanded && !query;
	if (showSuggestions) {
		const ids = new Set([preview?.primaryLanguage, ...startingLanguages]);
		for (const id of ids) {
			const item = id && byId.get(id);
			if (item && !initial.includes(item.value)) {
				suggestions.push(item);
			}
		}
	}
	const matches = query
		? options
				.map((item) => ({ item, rank: matchRank(item.terms, query) }))
				.filter(({ rank }) => rank !== -1)
				.sort((a, b) => a.rank - b.rank)
				.map(({ item }) => item)
		: options;
	// Some script-specific fonts have no languages in the starting set.
	if (showSuggestions && !suggestions.length) {
		suggestions.push(
			...options.filter((item) => !initial.includes(item.value)).slice(0, 4),
		);
	}
	const visible = showSuggestions
		? [
				...options.filter((item) => initial.includes(item.value)),
				...suggestions,
			]
		: matches;
	const items = visible.map(({ value, label, native, lang }) => ({
		lang,
		value,
		label,
		native,
		isRefined: selected.includes(value),
		pinned: showSuggestions && initial.includes(value),
	}));
	return (
		<DropdownList
			label={preview?.label ?? label}
			ariaLabel={preview ? 'Preview language' : 'Languages'}
			w="100%"
			dropdownWidth="min(340px, calc(100vw - 24px))"
			single={Boolean(preview)}
			items={[
				...subsets,
				...(preview && !query
					? [
							{
								label: 'Recommended',
								value: '',
								isRefined: selected.includes(''),
							},
						]
					: []),
				...items,
			]}
			refine={(id) => {
				if (!preview && showSuggestions && !pinned) {
					setPinned(selected);
				}
				refine(id);
			}}
			search={
				!preview || options.length > 6
					? (value) => {
							setPinned(undefined);
							setSearch(value);
						}
					: undefined
			}
			browse={
				canBrowse ? { expanded: !showSuggestions, setExpanded } : undefined
			}
			onClose={() => setExpanded(false)}
		/>
	);
}
