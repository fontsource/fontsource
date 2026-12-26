import {
	mkdirSync,
	readdirSync,
	readFileSync,
	unlinkSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

import spec from '@fontsource-utils/api/openapi.json';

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
		'Select an endpoint to view its parameters, response and examples. You can send a request directly from the playground.',
	];
	const groups = new Map<string, { id: string; link: string }[]>();
	for (const [path, methods] of Object.entries(spec.paths)) {
		for (const [method, operation] of Object.entries(methods)) {
			const { operationId, summary, description, tags } = operation;
			const group = [
				'listPublishedPackages',
				'getPackageOutput',
				'resolveFontPackages',
			].includes(operationId)
				? 'Packages'
				: tags[0];
			const endpoint = `${method.toUpperCase()} ${path}`;
			const entries = groups.get(group) ?? [];
			entries.push({
				id: operationId,
				link: `<EndpointLink method="${method.toUpperCase()}" href="/docs/api/reference/${operationId}" title="${summary}" path="${path}" />`,
			});
			groups.set(group, entries);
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
	for (const [group, entries] of groups) {
		pages.push(`---${group}---`, ...entries.map((entry) => entry.id));
		index.push('', `## ${group}`, '', ...entries.map((entry) => entry.link));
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
