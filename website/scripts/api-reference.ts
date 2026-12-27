import {
	mkdirSync,
	readdirSync,
	readFileSync,
	unlinkSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

import spec from '@fontsource-utils/api/openapi.json';

// Group related operations across OpenAPI tags without changing Swagger.
const sections: Record<string, string[]> = {
	Fonts: ['listFonts', 'getFont', 'listFontValues'],
	'Variable Fonts': [
		'listVariableFonts',
		'getVariableFont',
		'listAxisRegistry',
	],
	Packages: [
		'listPublishedPackages',
		'getPackageOutput',
		'getFontVersions',
		'resolveFontPackages',
	],
	'Files and Downloads': [
		'getCssFile',
		'getBinaryAsset',
		'downloadFont',
		'getFontOpenGraphImage',
	],
	Statistics: ['listStats', 'getFontStats', 'getStatsBadge'],
	'Registry Families': [
		'listRegistryFamilies',
		'getRegistryFamily',
		'getRegistryFamilySymbols',
		'getRegistryTaxonomy',
		'getRegistryRevision',
	],
	'Languages and Axes': [
		'listRegistryLanguages',
		'listRegistrySubsets',
		'getRegistrySubset',
		'listRegistryAxes',
	],
	'Source Fonts': [
		'getRegistrySource',
		'getRegistrySourcePreview',
		'getRegistrySourceCapabilities',
	],
	'Web Assets': [
		'getPreparedArtifact',
		'getPreparedArtifactFile',
		'getPreparedArtifactFont',
	],
};

// Generate before React Router discovers prerender paths. Ordinary MDX keeps the
// reference in the same navigation, search and Markdown exports as the guides.
export function generateReference(directory: string) {
	const files = new Map<string, string>();
	const pages = ['index'];
	const index = [
		'---',
		'title: All Endpoints',
		'description: Explore Fontsource API endpoints and try requests.',
		'---',
		'',
		"import { EndpointLink } from '../../../app/components/docs/MethodBadge';",
		'',
		'# All Endpoints',
		'',
		'Choose an endpoint to see its parameters and example responses. Select **Try in Playground** to send a request.',
	];
	const links = new Map<string, string>();
	for (const [path, methods] of Object.entries(spec.paths)) {
		for (const [method, operation] of Object.entries(methods)) {
			const { operationId, summary, description } = operation;
			// Retain the redirect in the SDK for existing clients, not in new integrations.
			if (operationId === 'legacyFontFileRedirect') {
				continue;
			}
			const endpoint = `${method.toUpperCase()} ${path}`;
			links.set(
				operationId,
				`<EndpointLink method="${method.toUpperCase()}" href="/docs/api/reference/${operationId}" title="${summary}" path="${path}" />`,
			);
			files.set(
				`${operationId}.mdx`,
				[
					'---',
					`title: ${JSON.stringify(summary)}`,
					`description: ${JSON.stringify(endpoint)}`,
					`method: ${method.toUpperCase()}`,
					'---',
					'',
					"import { ApiOperation } from '../../../app/components/docs/ApiOperation';",
					'',
					`# ${summary}`,
					'',
					description,
					'',
					'## HTTP Request',
					'',
					`<ApiOperation path="${path}" method="${method}" />`,
					'',
				].join('\n'),
			);
		}
	}
	for (const [group, ids] of Object.entries(sections)) {
		pages.push(`---${group}---`, ...ids);
		index.push('', `## ${group}`, '');
		for (const id of ids) {
			const link = links.get(id);
			if (!link) {
				throw new Error(`Unknown or repeated API operation: ${id}`);
			}
			index.push(link);
			links.delete(id);
		}
	}
	if (links.size) {
		throw new Error(
			`Missing API reference groups for: ${[...links.keys()].join(', ')}`,
		);
	}
	index.push(
		'',
		'## OpenAPI',
		'',
		'[Download the OpenAPI document](https://api.fontsource.org/openapi.json) or [open Swagger UI](https://api.fontsource.org/docs).',
	);
	files.set('index.mdx', index.join('\n'));
	files.set(
		'meta.json',
		`${JSON.stringify({ title: 'API Reference', pages }, null, '\t')}\n`,
	);
	mkdirSync(directory, { recursive: true });
	const existing = new Set(readdirSync(directory));
	for (const [name, content] of files) {
		const file = join(directory, name);
		if (!existing.delete(name) || readFileSync(file, 'utf8') !== content) {
			writeFileSync(file, content);
		}
	}
	for (const name of existing) {
		if (name.endsWith('.mdx')) {
			unlinkSync(join(directory, name));
		}
	}
}
