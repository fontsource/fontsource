import {
	ActionIcon,
	Combobox,
	Loader,
	TextInput,
	useVirtualizedCombobox,
	VisuallyHidden,
} from '@mantine/core';
import { useEffect, useId, useState } from 'react';
import { Form, Link, useNavigate } from 'react-router';

import { IconSearch } from '@/components/icons';
import { recommendationLabel } from '@/utils/font-labels';
import { getFontDisplayName } from '@/utils/font-summary';
import {
	type FontMatch,
	fontMatchAttributes,
	MAX_SEARCH_QUERY_LENGTH,
} from '@/utils/search';
import classes from './HeaderSearch.module.css';

export const HeaderSearch = () => {
	const [query, setQuery] = useState('');
	const [matches, setMatches] = useState<FontMatch[]>([]);
	const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('ready');
	const searchQuery = query.trim();
	useEffect(() => {
		if (!searchQuery) {
			return;
		}
		let active = true;
		const timeout = window.setTimeout(async () => {
			try {
				const { DEFAULT_SEARCH_INDEX, searchClient } = await import(
					'@/utils/algolia-client'
				);
				if (!active) {
					return;
				}
				const { results } = await searchClient.searchForHits<FontMatch>({
					requests: [
						{
							indexName: DEFAULT_SEARCH_INDEX,
							query: searchQuery,
							hitsPerPage: 5,
							attributesToRetrieve: [...fontMatchAttributes],
							attributesToHighlight: [],
						},
					],
				});
				if (active) {
					setMatches(results[0].hits);
					setStatus('ready');
				}
			} catch {
				if (active) {
					setStatus('error');
				}
			}
		}, 300);
		return () => {
			active = false;
			window.clearTimeout(timeout);
		};
	}, [searchQuery]);

	return (
		<QuickSearch
			{...{ query, matches, status, setQuery, setMatches, setStatus }}
		/>
	);
};
export function QuickSearch({
	query,
	matches,
	status,
	setQuery,
	setMatches,
	setStatus,
}: {
	query: string;
	matches: FontMatch[];
	status: 'ready' | 'loading' | 'error';
	setQuery: (query: string) => void;
	setMatches: (matches: FontMatch[]) => void;
	setStatus: (status: 'ready' | 'loading' | 'error') => void;
}) {
	const navigate = useNavigate();
	const id = useId();
	const [selectedIndex, setSelectedIndex] = useState(-1);
	const openFont = (fontId: string) => {
		combobox.closeDropdown();
		setQuery('');
		setMatches([]);
		void navigate(`/fonts/${encodeURIComponent(fontId)}`);
	};
	const combobox = useVirtualizedCombobox({
		totalOptionsCount: matches.length,
		selectedOptionIndex: selectedIndex,
		setSelectedOptionIndex: setSelectedIndex,
		getOptionId: (index) => `${id}-${index}`,
		onSelectedOptionSubmit: (index) => openFont(matches[index].objectID),
		onDropdownClose: () => setSelectedIndex(-1),
	});
	const searchQuery = query.trim();
	const resultsUrl = `/?${new URLSearchParams({ query: searchQuery })}`;

	return (
		<search
			className={classes.search}
			aria-label="Quick font search"
			onBlur={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget)) {
					combobox.closeDropdown();
				}
			}}
		>
			<Form action="/" onSubmit={() => combobox.closeDropdown()}>
				<Combobox
					store={combobox}
					position="bottom-start"
					withinPortal={false}
					classNames={{ dropdown: classes.dropdown, option: classes.option }}
					readOnly={!searchQuery}
					onOptionSubmit={openFont}
				>
					<Combobox.Target
						withExpandedAttribute
						// Mantine drops undefined overrides; an empty value clears its cached option.
						aria-activedescendant={
							combobox.dropdownOpened && selectedIndex >= 0
								? `${id}-${selectedIndex}`
								: ''
						}
					>
						<TextInput
							type="search"
							aria-autocomplete="list"
							name="query"
							aria-label="Search fonts"
							placeholder="Search fonts"
							autoComplete="off"
							autoCorrect="off"
							spellCheck={false}
							maxLength={MAX_SEARCH_QUERY_LENGTH}
							value={query}
							onChange={(event) => {
								const value = event.currentTarget.value;
								setQuery(value);
								if (value.trim() !== searchQuery) {
									setMatches([]);
									setStatus(value.trim() ? 'loading' : 'ready');
								}
								combobox.resetSelectedOption();
								if (value.trim()) {
									combobox.openDropdown();
								} else {
									combobox.closeDropdown();
								}
							}}
							onFocus={() => {
								if (searchQuery) {
									combobox.openDropdown();
								}
							}}
							onClick={() => {
								if (searchQuery) {
									combobox.openDropdown();
								}
							}}
							classNames={{ input: classes.input }}
							rightSectionWidth={38}
							rightSectionPointerEvents="all"
							rightSection={
								<ActionIcon
									type="submit"
									variant="transparent"
									color="gray"
									size={30}
									radius={3}
									aria-label="Search fonts"
								>
									<IconSearch aria-hidden height={17} />
								</ActionIcon>
							}
						/>
					</Combobox.Target>
					<Combobox.Dropdown hidden={!searchQuery}>
						<Combobox.Options aria-label="Matching fonts">
							{status === 'ready' &&
								matches.map((font, index) => (
									<Combobox.Option
										value={font.objectID}
										key={font.objectID}
										id={`${id}-${index}`}
										selected={selectedIndex === index}
										aria-selected={selectedIndex === index}
									>
										<bdi className={classes.family}>
											{getFontDisplayName(font)}
											{font.recommendation && (
												<span className={classes.recommendation}>
													{recommendationLabel(font.recommendation)}
												</span>
											)}
										</bdi>
										<span className={classes.category}>
											{font.category.replaceAll('-', ' ')}
										</span>
									</Combobox.Option>
								))}
						</Combobox.Options>
						<div role="status">
							{status === 'loading' && (
								<div className={classes.message}>
									<Loader size={14} />
									Searching fonts…
								</div>
							)}
							{status === 'error' && (
								<div className={classes.message}>
									Couldn’t load suggestions. Use the search button or press
									Enter.
								</div>
							)}
							{status === 'ready' && matches.length === 0 && (
								<div className={classes.message}>No matching fonts.</div>
							)}
							{status === 'ready' && matches.length > 0 && (
								<VisuallyHidden>
									{matches.length === 1
										? '1 suggestion available.'
										: `${matches.length} suggestions available.`}
								</VisuallyHidden>
							)}
						</div>
						<Link
							to={resultsUrl}
							className={classes.allResults}
							onClick={() => combobox.closeDropdown()}
						>
							View all results for “<bdi>{searchQuery}</bdi>”
						</Link>
					</Combobox.Dropdown>
				</Combobox>
			</Form>
		</search>
	);
}
