import type { ListRegistryLanguagesResponse } from '@fontsource-utils/api';
import { useMounted } from '@mantine/hooks';
import { useMemo, useState } from 'react';

import { normalizeSearchValue } from '@/utils/search';
import { DropdownList } from './Dropdown';

interface LanguagePickerProps {
	languages: ListRegistryLanguagesResponse;
	selected: string[];
	refine: (value: string) => void;
	subsets?: { label: string; value: string; isRefined: boolean }[];
	preview?: { label: string; primaryLanguage?: string; fontFamily?: string };
}

// A small, script-diverse starting point, not a ranking of the catalog.
const startingLanguages = [
	'en_Latn',
	'es_Latn',
	'fr_Latn',
	'ja_Jpan',
	'ar_Arab',
	'zh_Hans',
	'de_Latn',
	'pt_Latn',
	'hi_Deva',
	'ko_Kore',
	'ru_Cyrl',
	'it_Latn',
];

const preferredIds = () =>
	navigator.languages.flatMap((tag) => {
		try {
			const { language, script, region } = new Intl.Locale(tag).maximize();
			return [`${language}_${script}_${region}`, `${language}_${script}`];
		} catch {
			return [];
		}
	});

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
	const mounted = useMounted();
	const query = searchTerm(search);
	// Keep the same rows under the pointer while checking several suggestions.
	const [pinned, setPinned] = useState<string[]>();
	const options = useMemo(
		() =>
			languages
				.map((language) => {
					const { id, name, preferredName, autonym } = language;
					const label = preferredName ?? name;
					return {
						value: id,
						label,
						native: autonym !== label ? autonym : undefined,
						sample: language.sampleText?.short,
						lang: `${language.language}-${language.script}`,
						terms: [name, preferredName, autonym, id].map((term) =>
							searchTerm(term ?? ''),
						),
					};
				})
				.sort((a, b) => collator.compare(a.label, b.label)),
		[languages],
	);
	const preferences = useMemo(() => (mounted ? preferredIds() : []), [mounted]);
	const chosen = options.filter((item) => selected.includes(item.value));
	const labels = [...subsets, ...chosen].map((item) => item.label);
	const label =
		labels.length > 1
			? `${labels[0]} + ${labels.length - 1}`
			: (labels[0] ?? 'All languages');
	const initial = pinned ?? selected;
	const suggestions: typeof options = [];
	const canBrowse = options.length > 8;
	const showSuggestions = canBrowse && !expanded && !query;
	if (showSuggestions) {
		const limit = preview
			? 4 - chosen.length
			: Math.max(3, 6 - initial.length - subsets.length);
		const ids = new Set([
			preview?.primaryLanguage,
			...preferences,
			...startingLanguages,
		]);
		for (const id of ids) {
			const item = options.find((option) => option.value === id);
			if (item && !initial.includes(item.value)) {
				suggestions.push(item);
			}
			if (suggestions.length >= limit) {
				break;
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
	const items = visible.map(({ value, label, native, sample, lang }) => ({
		lang,
		value,
		label,
		native,
		sample: preview ? sample : undefined,
		isRefined: selected.includes(value),
		pinned: showSuggestions && initial.includes(value),
	}));
	return (
		<DropdownList
			label={preview?.label ?? label}
			ariaLabel={preview ? 'Preview sample' : 'Languages'}
			w="100%"
			dropdownWidth="min(340px, calc(100vw - 24px))"
			single={Boolean(preview)}
			sampleFont={preview?.fontFamily}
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
