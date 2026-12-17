import { useMount } from '@legendapp/state/react';
import { createContext, type ReactNode, useContext, useState } from 'react';
import invariant from 'tiny-invariant';

import { syncValidatedLocalStorage } from '@/utils/legend-persistence';
import { currentProjectSnapshotSchema } from './model';
import { type CurrentProjectStore, createCurrentProjectStore } from './store';

const STORAGE_KEY = 'fontsource.font-set';
export const CurrentProjectContext = createContext<
	CurrentProjectStore | undefined
>(undefined);

const CurrentProjectProvider = ({ children }: { children: ReactNode }) => {
	const [store] = useState(createCurrentProjectStore);

	useMount(() => {
		syncValidatedLocalStorage({
			key: STORAGE_KEY,
			schema: currentProjectSnapshotSchema,
			state$: store.state$,
			ready$: store.ready$,
			onUnavailable: () => store.storageUnavailable$.set(true),
		});
	});

	return (
		<CurrentProjectContext.Provider value={store}>
			{children}
		</CurrentProjectContext.Provider>
	);
};

const useCurrentProjectStore = () => {
	const store = useContext(CurrentProjectContext);
	invariant(
		store,
		'useCurrentProjectStore must be used within CurrentProjectProvider.',
	);
	return store;
};

const useCurrentProjectStoreOptional = () => useContext(CurrentProjectContext);

export {
	CurrentProjectProvider,
	useCurrentProjectStore,
	useCurrentProjectStoreOptional,
};
