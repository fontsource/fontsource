import { Notifications } from '@mantine/notifications';
import { type ReactNode, useState } from 'react';

import { CollectionsContext } from '@/features/collections/CollectionsProvider';
import { createCollectionsStore } from '@/features/collections/store';
import { CurrentProjectContext } from '@/features/projects/CurrentProjectProvider';
import { createCurrentProjectStore } from '@/features/projects/store';

export function Stores({
	children,
	ready = true,
}: {
	children: ReactNode;
	ready?: boolean;
}) {
	const [collections] = useState(() => {
		const store = createCollectionsStore();
		store.ready$.set(ready);
		if (ready) {
			store.createCollection('Editorial shortlist');
		}
		return store;
	});
	const [project] = useState(() => {
		const store = createCurrentProjectStore();
		store.ready$.set(ready);
		return store;
	});
	return (
		<CollectionsContext.Provider value={collections}>
			<CurrentProjectContext.Provider value={project}>
				<Notifications />
				{children}
			</CurrentProjectContext.Provider>
		</CollectionsContext.Provider>
	);
}
