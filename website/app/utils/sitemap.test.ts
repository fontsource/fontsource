import { http, server } from '@fontsource-utils/testing/http';
import { RouterContextProvider } from 'react-router';
import { expect, it, vi } from 'vitest';

import { serveApi } from '../../test/api';
import { loader } from '../routes/[sitemap.xml]';
import { cloudflareContext } from './cloudflare-context';

vi.mock('./docs/source.server', () => ({ source: { getPages: () => [] } }));

it('lists the preview, download page and family details, never the ZIP action or an unavailable family', async () => {
	serveApi('/v1/packages', { inter: { static: '1' }, old: { static: '1' } });
	serveApi('/v1/families', [
		{
			id: 'inter',
			family: 'Inter',
			tags: [],
			classifications: [],
		},
		{ id: 'old', family: 'Old', deprecation: { retired: true } },
		{ id: 'unpublished', family: 'Unpublished' },
	]);
	serveApi('/v1/taxonomy', { classifications: {}, tags: {}, tagGroups: {} });
	server.use(
		http.post(/\.algolia(?:net\.com|\.net)\/1\/indexes\/\*\/queries/, () =>
			Response.json({ results: [{ facets: {} }] }),
		),
	);
	const url = new URL('https://fontsource.test/sitemap.xml');
	const response = await loader({
		request: new Request(url),
		url,
		params: {},
		context: new RouterContextProvider(
			new Map([[cloudflareContext, { env: {} }]]),
		),
		pattern: '/sitemap.xml',
	});
	if (!(response instanceof Response)) {
		throw new Error('Expected XML response');
	}
	const xml = await response.text();
	const paths = Array.from(
		xml.matchAll(/<loc>https:\/\/fontsource\.org(.*?)<\/loc>/g),
		(match) => match[1],
	);
	expect(paths.filter((path) => path.startsWith('/fonts/'))).toEqual([
		'/fonts/inter',
		'/fonts/inter/use',
		'/fonts/inter/about',
	]);
	expect(paths.filter((path) => path.startsWith('/font-index/'))).toEqual([
		'/font-index/i',
	]);
	expect(paths).toContain('/tools/converter');
});
