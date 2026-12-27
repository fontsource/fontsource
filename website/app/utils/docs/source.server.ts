import { llms, loader } from 'fumadocs-core/source';

import { docs } from './collection';

export const source = loader({
	baseUrl: '/docs',
	source: docs.toFumadocsSource(),
});

export const endpoints = Object.fromEntries(
	source.getPages().flatMap(({ url, data: { endpoint } }) => {
		if (!endpoint) {
			return [];
		}
		const { method, label } = endpoint;
		return [[url, { method, label }]] as const;
	}),
);

const cacheDocsData = import.meta.env.PROD;
let docsLLMsIndex: string | undefined;

export const getSerializedPageTree = () =>
	source.serializePageTree(source.pageTree);

const docsLLMs = llms(source);

export const getDocsLLMsIndex = () => {
	if (!cacheDocsData) {
		return docsLLMs.index();
	}

	docsLLMsIndex ??= docsLLMs.index();
	return docsLLMsIndex;
};
