import { useValue } from '@legendapp/state/react';
import { useLocation } from 'react-router';

import { useCollectionsStore } from '@/features/collections/CollectionsProvider';
import { useCurrentProjectStore } from '@/features/projects/CurrentProjectProvider';
import classes from './AppShell.module.css';
import { Footer } from './Footer';
import { Header } from './Header';

interface AppShellProps {
	children: React.ReactNode;
}

export const AppShell = ({ children }: AppShellProps) => {
	const collectionsUnavailable = useValue(
		useCollectionsStore().storageUnavailable$,
	);
	const fontSetUnavailable = useValue(
		useCurrentProjectStore().storageUnavailable$,
	);
	const isNotHome = useLocation().pathname !== '/';

	return (
		<>
			<a className={classes.skipLink} href="#main-content">
				Skip to content
			</a>
			<Header />
			{(collectionsUnavailable || fontSetUnavailable) && (
				<p className={classes.storageWarning} role="alert">
					{collectionsUnavailable && fontSetUnavailable
						? 'This browser can’t save your collections or font set.'
						: collectionsUnavailable
							? 'This browser can’t save your collections.'
							: 'This browser can’t save your font set.'}{' '}
					Changes may be lost if you reload or close this tab.
				</p>
			)}
			<main id="main-content" tabIndex={-1}>
				{children}
			</main>
			{isNotHome && <Footer style={{ marginTop: 'auto' }} />}
		</>
	);
};
