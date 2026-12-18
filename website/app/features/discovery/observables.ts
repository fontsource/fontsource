import type { ObservableObject } from '@legendapp/state';

interface SearchObject {
	size: number;
	collectionId: string | null;
	preview: {
		customValue: string;
		subsetText?: string;
	};
	display: 'list' | 'grid';
}

type SearchState = ObservableObject<SearchObject>;

const createSearchState = (): SearchObject => ({
	size: 32,
	collectionId: null,
	preview: { customValue: '' },
	display: 'grid',
});

export { createSearchState, type SearchObject, type SearchState };
