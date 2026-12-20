import type { LoaderFunction } from 'react-router';

import { cacheHeaders } from '@/utils/cache';

const prod = `User-agent: *
Allow: /
Disallow: /v1/
Content-Signal: ai-train=yes, search=yes, ai-input=yes

Sitemap: https://fontsource.org/sitemap.xml`;

export const loader: LoaderFunction = async () => {
	return new Response(prod, {
		headers: {
			'Content-Type': 'text/plain',
			...cacheHeaders.stable,
		},
	});
};
