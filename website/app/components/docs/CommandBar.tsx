import { Drawer, Group, UnstyledButton } from '@mantine/core';
import { useHotkeys } from '@mantine/hooks';
import { IconBook2, IconLayoutSidebar, IconSearch } from '@tabler/icons-react';
import { lazy, Suspense, useRef, useState } from 'react';

import classes from './CommandBar.module.css';
import { LeftSidebar } from './LeftSidebar';

type SearchDialogComponent = typeof import('./SearchDialog')['SearchDialog'];

let searchDialogPromise:
	| Promise<{ default: SearchDialogComponent }>
	| undefined;

const loadSearchDialog = () => {
	searchDialogPromise ??= import('./SearchDialog').then((module) => ({
		default: module.SearchDialog,
	}));
	return searchDialogPromise;
};

const SearchDialog = lazy(loadSearchDialog);

export const CommandBar = () => {
	const [panel, setPanel] = useState<'navigation' | 'search' | null>(null);
	const searchButton = useRef<HTMLButtonElement>(null);
	const close = () => setPanel(null);

	const warmSearchDialog = () => {
		void loadSearchDialog();
	};

	const openSearchDialog = () => {
		warmSearchDialog();
		setPanel('search');
	};

	useHotkeys([['mod+K', openSearchDialog]]);

	return (
		<div className={classes.bar}>
			<div className={classes.inner}>
				<Group
					visibleFrom="sm"
					className={classes.identity}
					gap={12}
					wrap="nowrap"
				>
					<IconBook2 size={22} stroke={1.8} aria-hidden="true" />
					<span>Documentation</span>
				</Group>
				<UnstyledButton
					hiddenFrom="sm"
					type="button"
					className={classes.menu}
					aria-label="Browse documentation"
					aria-haspopup="dialog"
					aria-expanded={panel === 'navigation'}
					onClick={() => setPanel('navigation')}
				>
					<IconLayoutSidebar size={22} stroke={1.8} aria-hidden="true" />
					Documentation
				</UnstyledButton>
				<Group className={classes.actions} justify="flex-end" wrap="nowrap">
					<UnstyledButton
						type="button"
						ref={searchButton}
						className={classes.search}
						aria-label="Search documentation"
						aria-haspopup="dialog"
						aria-keyshortcuts="Control+K Meta+K"
						onFocus={warmSearchDialog}
						onPointerEnter={warmSearchDialog}
						onClick={openSearchDialog}
					>
						<IconSearch size={18} stroke={1.8} aria-hidden="true" />
						<span>Search docs</span>
						<kbd>Ctrl K</kbd>
					</UnstyledButton>
				</Group>
			</div>
			<Drawer
				opened={panel === 'navigation'}
				onClose={close}
				title="Documentation"
				size="min(22rem, 92vw)"
				padding={0}
				classNames={{
					content: classes.drawer,
					body: classes.drawerBody,
					header: classes.drawerHeader,
				}}
				closeButtonProps={{ 'aria-label': 'Close documentation navigation' }}
			>
				<LeftSidebar toggle={close} />
			</Drawer>
			{panel === 'search' && (
				<Suspense fallback={null}>
					<SearchDialog
						open
						onClose={() => {
							close();
							searchButton.current?.focus({ preventScroll: true });
						}}
					/>
				</Suspense>
			)}
		</div>
	);
};
