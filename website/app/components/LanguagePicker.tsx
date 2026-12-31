import type { ListLanguagesResponse } from '@fontsource-utils/api';
import { useMemo, useState } from 'react';

import {
	languageAliases,
	matchRank,
	scriptNames,
	searchTerm,
} from '@/utils/search';
import { DropdownList } from './Dropdown';

interface LanguagePickerProps {
	languages: ListLanguagesResponse;
	selected: string[];
	refine: (value: string) => void;
	subsets?: { label: string; value: string; isRefined: boolean }[];
	preview?: {
		label: string;
		primaryLanguage?: string;
		load?: () => void;
		status?: 'idle' | 'loading' | 'failed' | 'ready';
	};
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

const noSubsets: never[] = [];

export function LanguagePicker({
	languages,
	selected,
	refine,
	subsets = noSubsets,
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
						script: searchTerm(scriptNames.of(language.script) ?? ''),
						terms: [
							name,
							preferredName,
							autonym,
							id,
							...(languageAliases[id] ?? []),
						].map((term) => searchTerm(term ?? '')),
					};
				})
				.sort((a, b) => collator.compare(a.label, b.label)),
		[languages],
	);
	const byId = useMemo(
		() => new Map(options.map((item) => [item.value, item])),
		[options],
	);
	// The search results and pinned suggestions may omit selected languages.
	const selection: { label: string }[] = [...subsets];
	for (const id of new Set(selected)) {
		const option = byId.get(id);
		if (option) {
			selection.push(option);
		}
	}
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
				.map((item) => {
					const rank = matchRank(item.terms, query);
					return {
						item,
						rank: rank === -1 && item.script.includes(query) ? 3 : rank,
					};
				})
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
			label={preview?.label ?? 'All languages'}
			selection={preview ? undefined : selection}
			ariaLabel={preview ? 'Preview language' : 'Languages'}
			w="100%"
			dropdownWidth="min(340px, calc(100vw - 24px))"
			single={Boolean(preview)}
			onOpen={preview?.load}
			status={
				preview?.status === 'loading'
					? 'Loading languages…'
					: preview?.status === 'failed'
						? 'Couldn’t load languages. Reopen to retry.'
						: undefined
			}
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
				!preview || preview.load || options.length > 6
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
