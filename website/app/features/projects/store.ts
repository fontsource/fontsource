import { observable, syncState } from '@legendapp/state';

import { type CurrentProjectSnapshot, MAX_FONT_SET_SIZE } from './model';

const createCurrentProjectStore = (
	initialSnapshot: CurrentProjectSnapshot = [],
) => {
	const state$ = observable<CurrentProjectSnapshot>(initialSnapshot);
	const ready$ = syncState(state$).isPersistLoaded;

	const isReady = () => ready$.peek();
	const getItems = () => state$.map((item$) => item$.get());

	const addFamilies = (familyIds: readonly string[]) => {
		if (!isReady()) {
			return;
		}

		const current = state$.peek();
		const missing = new Set(familyIds);
		for (const { familyId } of current) {
			missing.delete(familyId);
		}

		const additions = [...missing].slice(0, MAX_FONT_SET_SIZE - current.length);
		if (additions.length) {
			state$.set([...additions.map((familyId) => ({ familyId })), ...current]);
		}
		return {
			addedCount: additions.length,
			existingCount: familyIds.length - missing.size,
			skippedCount: missing.size - additions.length,
		};
	};

	const removeItem = (familyId: string) => {
		if (!isReady()) {
			return;
		}

		const index = state$.peek().findIndex((item) => item.familyId === familyId);
		if (index !== -1) {
			state$[index].delete();
		}
	};

	const clear = () => {
		if (isReady()) {
			state$.set([]);
		}
	};

	return {
		state$,
		ready$,
		storageUnavailable$: observable(false),
		getItems,
		addFamilies,
		removeItem,
		clear,
	};
};

type CurrentProjectStore = ReturnType<typeof createCurrentProjectStore>;

export type { CurrentProjectStore };
export { createCurrentProjectStore };
