import { useValue } from '@legendapp/state/react';
import {
	Badge,
	Menu,
	ScrollArea,
	UnstyledButton,
	VisuallyHidden,
} from '@mantine/core';
import { IconHeart } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';

import classes from '@/components/Dropdown.module.css';
import { IconCaret } from '@/components/icons';
import {
	CreateCollectionModal,
	ManageCollectionsModal,
} from './CollectionManager';
import { CollectionActions, CollectionSearch } from './CollectionMenu';
import { useCollectionsStore } from './CollectionsProvider';
import { filterCollections } from './model';

const ALL_FONTS_VALUE = 'all-fonts';

interface CollectionFilterProps {
	onCompareFavorites?: () => void;
	onChange: (collectionId: string | null) => void;
	value: string | null;
}

const CollectionFilter = ({
	onChange,
	value,
	onCompareFavorites,
}: CollectionFilterProps) => {
	const store = useCollectionsStore();
	const ready = useValue(store.ready$);
	const collections = useValue(store.getCollections);
	const [createOpened, setCreateOpened] = useState(false);
	const [manageOpened, setManageOpened] = useState(false);
	const [query, setQuery] = useState('');
	const targetRef = useRef<HTMLButtonElement>(null);
	const selectedCollection = collections.find(
		(collection) => collection.id === value,
	);
	const { normalizedQuery, visibleCollections, showSearch } = filterCollections(
		collections,
		query,
	);
	const restoreFocus = () => {
		if (!createOpened && !manageOpened) {
			targetRef.current?.focus();
		}
	};

	// Wait for persistence before treating a missing selection as deleted.
	useEffect(() => {
		if (ready && value && !selectedCollection) {
			onChange(null);
		}
	}, [onChange, ready, selectedCollection, value]);

	return (
		<>
			<Menu
				classNames={{
					dropdown: classes.dropdown,
					item: classes.item,
				}}
				onClose={() => setQuery('')}
				position="bottom-start"
				width="target"
				shadow="xs"
				transitionProps={{ duration: 100, transition: 'fade' }}
			>
				<Menu.Target>
					<UnstyledButton
						aria-label={`Font collection: ${selectedCollection?.name ?? 'All fonts'}`}
						className={classes.input}
						type="button"
						disabled={!ready}
						ref={targetRef}
						w="100%"
					>
						<span className={classes.label} dir="auto">
							{selectedCollection?.name ?? 'All fonts'}
						</span>
						<IconCaret className={classes.caret} aria-hidden="true" />
					</UnstyledButton>
				</Menu.Target>
				<Menu.Dropdown>
					<Menu.RadioGroup
						onChange={(nextValue) =>
							onChange(nextValue === ALL_FONTS_VALUE ? null : nextValue)
						}
						value={value ?? ALL_FONTS_VALUE}
					>
						<Menu.RadioItem closeMenuOnClick value={ALL_FONTS_VALUE}>
							All fonts
						</Menu.RadioItem>
						<Menu.Divider />
						<CollectionSearch
							showSearch={showSearch}
							query={query}
							setQuery={setQuery}
							matches={normalizedQuery ? visibleCollections.length : undefined}
						/>
						<ScrollArea.Autosize mah={240} type="scroll">
							{visibleCollections.length > 0 ? (
								visibleCollections.map((collection) => (
									<Menu.RadioItem
										closeMenuOnClick
										key={collection.id}
										rightSection={
											<Badge
												className={classes.count}
												variant="light"
												color="gray"
												size="sm"
											>
												{collection.fontIds.length}
												<VisuallyHidden>
													{' '}
													{collection.fontIds.length === 1 ? 'font' : 'fonts'}
												</VisuallyHidden>
											</Badge>
										}
										value={collection.id}
									>
										<span dir="auto">{collection.name}</span>
									</Menu.RadioItem>
								))
							) : (
								<Menu.Label>No matching collections</Menu.Label>
							)}
						</ScrollArea.Autosize>
					</Menu.RadioGroup>
					{onCompareFavorites && !normalizedQuery && (
						<Menu.Item
							closeMenuOnClick
							leftSection={<IconHeart size={16} aria-hidden />}
							onClick={onCompareFavorites}
						>
							Compare favorites
						</Menu.Item>
					)}
					<CollectionActions
						create={() => setCreateOpened(true)}
						manage={() => setManageOpened(true)}
					/>
				</Menu.Dropdown>
			</Menu>
			<CreateCollectionModal
				onClose={() => setCreateOpened(false)}
				onExitTransitionEnd={restoreFocus}
				opened={createOpened}
			/>
			<ManageCollectionsModal
				onClose={() => setManageOpened(false)}
				onCreateCollection={() => setCreateOpened(true)}
				onExitTransitionEnd={restoreFocus}
				onViewCollection={onChange}
				opened={manageOpened}
			/>
		</>
	);
};

export { CollectionFilter };
