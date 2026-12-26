import { createFromSource } from 'fumadocs-core/search/server';

import { referenceUrl } from './paths';
import { endpoints, source } from './source.server';

const docsSearch = createFromSource(source, {
	async buildIndex({ url, data }) {
		const { title, description, endpoint } = data;
		return {
			id: url,
			url,
			title,
			description,
			// Each directory row already has its own searchable page.
			structuredData:
				url === referenceUrl
					? { headings: [], contents: [] }
					: await data.structuredData(),
			breadcrumbs: endpoint
				? [endpoint.path]
				: url === referenceUrl
					? ['API Reference']
					: undefined,
		};
	},
});

export async function searchDocs(query: string) {
	if (query.length < 2) {
		return [];
	}

	const results = await docsSearch.search(query);
	// Search schemas and guide cards, but don't display raw JSON or MDX.
	return results
		.filter(({ type, url }) => {
			if (type === 'page') {
				return true;
			}
			if (url.startsWith('/docs/api/')) {
				return false;
			}
			return type !== 'text' || url.split('#')[0] !== '/docs/guides';
		})
		.slice(0, 8)
		.map((result) => ({
			...result,
			method: endpoints[result.url]?.method,
		}));
}
