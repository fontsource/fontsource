import { type Key, type ReactNode, useMemo, useState } from 'react';

import { SearchField } from '@/design-system/controls/SearchField';
import { Feedback } from '@/design-system/patterns/Feedback';
import { normalizeSearchValue } from '@/utils/search';
import classes from './SearchableMetadataList.module.css';

interface SearchableMetadataListProps<T> {
	emptyLabel: string;
	getKey: (item: T) => Key;
	getSearchText: (item: T) => string;
	itemName: { singular: string; plural: string };
	items: readonly T[];
	listClassName: string;
	listId: string;
	renderItem: (item: T) => ReactNode;
	searchLabel: string;
	searchId: string;
	searchThreshold: number;
}

const SearchableMetadataList = <T,>({
	emptyLabel,
	getKey,
	getSearchText,
	itemName,
	items,
	listClassName,
	listId,
	renderItem,
	searchLabel,
	searchId,
	searchThreshold,
}: SearchableMetadataListProps<T>) => {
	const [query, setQuery] = useState('');
	const normalizedQuery = normalizeSearchValue(query);
	const filteredItems = useMemo(
		() =>
			normalizedQuery
				? items.filter((item) =>
						normalizeSearchValue(getSearchText(item)).includes(normalizedQuery),
					)
				: items,
		[getSearchText, items, normalizedQuery],
	);
	return (
		<div className={classes.root}>
			{items.length > searchThreshold && (
				<SearchField
					id={searchId}
					label={searchLabel}
					className={classes.search}
					placeholder={`Search ${items.length.toLocaleString('en')} ${itemName.plural}`}
					value={query}
					aria-controls={listId}
					onChange={setQuery}
				/>
			)}

			{query && filteredItems.length > 0 && (
				<p className={classes.status} role="status">
					{filteredItems.length.toLocaleString('en')} matching{' '}
					{filteredItems.length === 1 ? itemName.singular : itemName.plural}
				</p>
			)}

			{filteredItems.length > 0 ? (
				<ul
					// biome-ignore lint/a11y/noNoninteractiveTabindex: The bounded results list scrolls independently.
					tabIndex={0}
					aria-label={itemName.plural}
					id={listId}
					className={`${classes.list} ${listClassName}`}
				>
					{filteredItems.map((item) => (
						<li key={getKey(item)}>{renderItem(item)}</li>
					))}
				</ul>
			) : (
				<Feedback id={listId}>
					{emptyLabel} “{query}”.
				</Feedback>
			)}
		</div>
	);
};

export { SearchableMetadataList };
