import { Menu, VisuallyHidden } from '@mantine/core';
import { IconPlus, IconSettings } from '@tabler/icons-react';
export function CollectionSearch({
	showSearch,
	query,
	setQuery,
	matches,
}: {
	showSearch: boolean;
	query: string;
	setQuery: (value: string) => void;
	matches?: number;
}) {
	return (
		<>
			{showSearch && (
				<Menu.Search
					aria-label="Search collections"
					dir="auto"
					onChange={(event) => setQuery(event.currentTarget.value)}
					placeholder="Search collections"
					value={query}
				/>
			)}
			<VisuallyHidden role="status">
				{matches !== undefined
					? `${matches} matching ${matches === 1 ? 'collection' : 'collections'}.`
					: ''}
			</VisuallyHidden>
		</>
	);
}
export function CollectionActions({
	create,
	manage,
}: {
	create: () => void;
	manage: () => void;
}) {
	return (
		<>
			<Menu.Divider />
			<Menu.Item
				closeMenuOnClick
				leftSection={<IconPlus size={16} />}
				onClick={create}
			>
				New collection…
			</Menu.Item>
			<Menu.Item
				closeMenuOnClick
				leftSection={<IconSettings size={16} />}
				onClick={manage}
			>
				Manage collections…
			</Menu.Item>
		</>
	);
}
