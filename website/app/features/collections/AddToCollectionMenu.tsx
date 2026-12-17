import { useValue } from '@legendapp/state/react';
import {
	ActionIcon,
	Button,
	Menu,
	ScrollArea,
	VisuallyHidden,
} from '@mantine/core';
import { IconFolderPlus } from '@tabler/icons-react';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import type { FontSummary } from '@/utils/font-summary';
import {
	CreateCollectionModal,
	ManageCollectionsModal,
} from './CollectionManager';
import { CollectionActions, CollectionSearch } from './CollectionMenu';
import menuClasses from './CollectionMenu.module.css';
import { useCollectionsStore } from './CollectionsProvider';
import type { CollectionFontLabel } from './model';
import { filterCollections } from './model';

const AddToCollectionMenu = ({ font }: { font: FontSummary }) => {
	const store = useCollectionsStore();
	const navigate = useNavigate();
	const ready = useValue(store.ready$);
	const collections = useValue(store.getCollections);
	const customCollections = collections.filter(
		(collection) => collection.kind === 'custom',
	);
	const [query, setQuery] = useState('');
	const { normalizedQuery, visibleCollections, showSearch } = filterCollections(
		customCollections,
		query,
	);
	const [createOpened, setCreateOpened] = useState(false);
	const [manageOpened, setManageOpened] = useState(false);
	const [announcement, setAnnouncement] = useState('');
	const targetRef = useRef<HTMLButtonElement>(null);
	const label = `Manage collections for ${font.family}`;
	const restoreFocus = () => {
		if (!createOpened && !manageOpened) {
			targetRef.current?.focus();
		}
	};

	return (
		<>
			<VisuallyHidden role="status">{announcement}</VisuallyHidden>
			<Menu
				classNames={{ dropdown: menuClasses.dropdown }}
				closeOnItemClick={false}
				onClose={() => setQuery('')}
				position="bottom-end"
				shadow="md"
			>
				<Menu.Target>
					<ActionIcon
						aria-label={label}
						color="purple.0"
						disabled={!ready}
						ref={targetRef}
						size="lg"
						title={label}
						type="button"
						variant="transparent"
					>
						<IconFolderPlus size={20} />
					</ActionIcon>
				</Menu.Target>
				<Menu.Dropdown>
					<Menu.Label>Collections</Menu.Label>
					<CollectionSearch
						showSearch={showSearch}
						query={query}
						setQuery={setQuery}
						matches={normalizedQuery ? visibleCollections.length : undefined}
					/>
					<ScrollArea.Autosize mah={240} type="scroll">
						{visibleCollections.length > 0 ? (
							visibleCollections.map((collection) => {
								const included = collection.fontIds.includes(font.id);
								return (
									<Menu.CheckboxItem
										checked={included}
										key={collection.id}
										onChange={(checked) => {
											if (checked) {
												store.addFontToCollection(collection.id, font);
											} else {
												store.removeFontFromCollection(collection.id, font.id);
											}
											setAnnouncement(
												`${checked ? 'Added' : 'Removed'} ${font.family} ${checked ? 'to' : 'from'} ${collection.name}.`,
											);
										}}
									>
										<span dir="auto">{collection.name}</span>
									</Menu.CheckboxItem>
								);
							})
						) : (
							<Menu.Label>
								{normalizedQuery
									? 'No matching collections'
									: 'No collections yet'}
							</Menu.Label>
						)}
					</ScrollArea.Autosize>
					<CollectionActions
						create={() => setCreateOpened(true)}
						manage={() => setManageOpened(true)}
					/>
				</Menu.Dropdown>
			</Menu>
			<CreateCollectionModal
				fonts={[font]}
				onClose={() => setCreateOpened(false)}
				onCreated={(collectionId) =>
					store.addFontToCollection(collectionId, font)
				}
				onExitTransitionEnd={restoreFocus}
				opened={createOpened}
			/>
			<ManageCollectionsModal
				onClose={() => setManageOpened(false)}
				onCreateCollection={() => setCreateOpened(true)}
				onExitTransitionEnd={restoreFocus}
				onViewCollection={(collectionId) =>
					navigate(`/?collection=${encodeURIComponent(collectionId)}`)
				}
				opened={manageOpened}
			/>
		</>
	);
};

const AddFontSetToCollectionMenu = ({
	fonts,
}: {
	fonts: readonly CollectionFontLabel[];
}) => {
	const store = useCollectionsStore();
	const ready = useValue(store.ready$);
	const [opened, setOpened] = useState(false);
	const targetRef = useRef<HTMLButtonElement>(null);

	return (
		<>
			<Button
				disabled={!ready || fonts.length === 0}
				leftSection={<IconFolderPlus size={17} />}
				onClick={() => setOpened(true)}
				ref={targetRef}
				type="button"
				variant="subtle"
			>
				Save as collection
			</Button>
			<CreateCollectionModal
				fonts={fonts}
				onClose={() => setOpened(false)}
				onCreated={(collectionId) =>
					store.addFontsToCollection(collectionId, fonts)
				}
				onExitTransitionEnd={() => targetRef.current?.focus()}
				opened={opened}
			/>
		</>
	);
};

export { AddFontSetToCollectionMenu, AddToCollectionMenu };
