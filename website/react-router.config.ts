import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Config } from '@react-router/dev/config';

import { generateReference } from './scripts/api-reference.ts';

const docsDirectory = fileURLToPath(new URL('./docs', import.meta.url));
const mdxExtension = '.mdx';

// Optimizer links can request a registry source. A static HTML or .data
// asset would bypass the loader regardless of the query string.
const staticPageRoutes = ['/tools', '/tools/converter'];
const staticResourceRoutes = ['/llms.txt', '/llms-full.txt', '/robots.txt'];

const getDocsPageRoutes = (directory: string): string[] => {
	const routes: string[] = [];

	for (const entry of readdirSync(directory, { withFileTypes: true })) {
		const entryPath = join(directory, entry.name);

		if (entry.isDirectory()) {
			routes.push(...getDocsPageRoutes(entryPath));
			continue;
		}

		if (!entry.isFile() || !entry.name.endsWith(mdxExtension)) {
			continue;
		}

		const docsPath = relative(docsDirectory, entryPath)
			.slice(0, -mdxExtension.length)
			.split(sep)
			.join('/');

		const routePath =
			docsPath === 'index'
				? '/docs'
				: `/docs/${docsPath.replace(/\/index$/, '')}`;
		routes.push(routePath);
	}

	return routes;
};

generateReference(join(docsDirectory, 'api/reference'));

const prerenderRoutes = [
	...staticPageRoutes,
	...staticResourceRoutes,
	// Docs pages use the dynamic docs.$ route, so each MDX page is listed.
	...getDocsPageRoutes(docsDirectory),
].sort();

export default {
	ssr: true,
	// Keep navigation independent of /__manifest requests, even on first load.
	routeDiscovery: { mode: 'initial' },
	prerender: prerenderRoutes,
} satisfies Config;
