import { globSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Config } from '@react-router/dev/config';

import { referencePath } from './app/utils/docs/paths.ts';
import { generateReference } from './scripts/api-reference.ts';

const docsDirectory = fileURLToPath(new URL('./docs', import.meta.url));

// Optimizer links can request a registry source. A static HTML or .data
// asset would bypass the loader regardless of the query string.
const staticPageRoutes = ['/tools', '/tools/converter'];
const staticResourceRoutes = ['/llms.txt', '/llms-full.txt', '/robots.txt'];

// Generate before discovery so API operations prerender like handwritten pages.
generateReference(join(docsDirectory, referencePath));

const docsRoutes = globSync('**/*.mdx', { cwd: docsDirectory }).map((file) => {
	const path = file.split(sep).join('/').slice(0, -'.mdx'.length);
	return `/docs/${path}`.replace(/\/index$/, '');
});

const prerenderRoutes = [
	...staticPageRoutes,
	...staticResourceRoutes,
	// Docs pages use the dynamic docs.$ route, so each MDX page is listed.
	...docsRoutes,
].sort();

export default {
	ssr: true,
	// Keep navigation independent of /__manifest requests, even on first load.
	routeDiscovery: { mode: 'initial' },
	prerender: prerenderRoutes,
} satisfies Config;
