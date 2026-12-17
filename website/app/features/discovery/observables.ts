import type { ObservableObject } from '@legendapp/state';

import { previewText } from '../../utils/preview-text';

interface SearchObject {
	size: number;
	collectionId: string | null;
	preview: {
		presetLabel: string;
		presetValue: string;
		customValue: string;
		forLanguages: string;
		languageId?: string;
	};
	display: 'list' | 'grid';
}

type SearchState = ObservableObject<SearchObject>;

const createSearchState = (): SearchObject => ({
	size: 32,
	collectionId: null,
	preview: {
		presetLabel: previewText.search.default.label,
		presetValue: previewText.search.default.value,
		customValue: '',
		forLanguages: '',
	},
	display: 'grid',
});

export { createSearchState, type SearchObject, type SearchState };
