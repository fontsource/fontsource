import type { SortedResult } from 'fumadocs-core/search';
import { createFromSource } from 'fumadocs-core/search/server';
import { llms, loader } from 'fumadocs-core/source';

import { docs } from './collection';

export const source = loader({
	baseUrl: '/docs',
	source: docs.toFumadocsSource(),
});

export const endpoints = Object.fromEntries(
	source.getPages().flatMap(({ url, data }) => {
		if (!data.method) {
			return [];
		}
		const label = data.title.replace(/^(?:Get (?:an? |the )?|List )/, '');
		return [[url, { method: data.method, label }]] as const;
	}),
);

// Keep bookmarks and Markdown links to retired documentation pages working.
export const docsRedirects = new Map([
	['getting-started/migrate-v5', '/docs/getting-started/migrate-v6'],
	[
		'api/reference/legacyFontFileRedirect',
		'/docs/api/reference/getBinaryAsset',
	],
	['api/fonts', '/docs/api/reference/listFonts'],
	['api/fontlist', '/docs/api/reference/listFontValues'],
	['api/variable', '/docs/api/reference/getVariableFont'],
	['api/axis-registry', '/docs/api/reference/listAxisRegistry'],
	['api/version', '/docs/api/reference/getFontVersions'],
	['api/stats', '/docs/api/reference/listStats'],
	['api/assets', '/docs/api/font-id'],
]);

const docsSearch = createFromSource(source, {
	async buildIndex({ url, data }) {
		const { title, description, method } = data;
		return {
			id: url,
			url,
			title,
			description,
			// Each directory row already has its own searchable page.
			structuredData:
				url === '/docs/api/reference'
					? { headings: [], contents: [] }
					: await data.structuredData(),
			// Operation descriptions are generated as "METHOD /path".
			breadcrumbs: method
				? [description.slice(method.length + 1)]
				: url === '/docs/api/reference'
					? ['API Reference']
					: undefined,
		};
	},
});
const cacheDocsData = import.meta.env.PROD;
let docsLLMsIndex: string | undefined;

export const getSerializedPageTree = () =>
	source.serializePageTree(source.pageTree);

export const searchDocs = (query: string): Promise<SortedResult[]> =>
	docsSearch.search(query);

const docsLLMs = llms(source);

export const getDocsLLMsIndex = () => {
	if (!cacheDocsData) {
		return docsLLMs.index();
	}

	docsLLMsIndex ??= docsLLMs.index();
	return docsLLMsIndex;
};
