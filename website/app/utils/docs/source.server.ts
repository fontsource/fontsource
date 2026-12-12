import type { SortedResult } from 'fumadocs-core/search';
import { createFromSource } from 'fumadocs-core/search/server';
import { llms, loader } from 'fumadocs-core/source';

import { docs } from './collection';

export const source = loader({
	baseUrl: '/docs',
	source: docs.toFumadocsSource(),
});

const docsSearch = createFromSource(source);
const cacheDocsData = import.meta.env.PROD;
let docsLLMsIndex: string | undefined;

export const getSerializedPageTree = () =>
	source.serializePageTree(source.pageTree);

export const searchDocs = (
	query: string,
	limit: number,
): Promise<SortedResult[]> => docsSearch.search(query, { limit });

const docsLLMs = llms(source);

export const getDocsLLMsIndex = () => {
	if (!cacheDocsData) {
		return docsLLMs.index();
	}

	docsLLMsIndex ??= docsLLMs.index();
	return docsLLMsIndex;
};
