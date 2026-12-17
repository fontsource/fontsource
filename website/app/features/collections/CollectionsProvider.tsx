import { useMount } from '@legendapp/state/react';
import { createContext, type ReactNode, useContext, useState } from 'react';
import invariant from 'tiny-invariant';

import { syncValidatedLocalStorage } from '@/utils/legend-persistence';
import { collectionsSnapshotSchema } from './model';
import { type CollectionsStore, createCollectionsStore } from './store';

const STORAGE_KEY = 'fontsource.collections';
export const CollectionsContext = createContext<CollectionsStore | undefined>(
	undefined,
);

const CollectionsProvider = ({ children }: { children: ReactNode }) => {
	const [store] = useState(createCollectionsStore);

	useMount(() => {
		syncValidatedLocalStorage({
			key: STORAGE_KEY,
			schema: collectionsSnapshotSchema,
			state$: store.state$,
			ready$: store.ready$,
			onUnavailable: () => store.storageUnavailable$.set(true),
		});
	});

	return (
		<CollectionsContext.Provider value={store}>
			{children}
		</CollectionsContext.Provider>
	);
};

const useCollectionsStore = () => {
	const store = useContext(CollectionsContext);
	invariant(
		store,
		'useCollectionsStore must be used within CollectionsProvider.',
	);
	return store;
};

export { CollectionsProvider, useCollectionsStore };
