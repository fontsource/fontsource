import {
	mkdirSync,
	readdirSync,
	readFileSync,
	unlinkSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

import spec from '@fontsource-utils/api/openapi.json' with { type: 'json' };

import { referenceUrl } from '../app/utils/docs/paths.ts';
import { sections } from './api-sections.ts';

interface Operation {
	path: string;
	method: string;
	summary: string;
	description: string;
}

function collectOperations() {
	const operations = new Map<string, Operation>();
	for (const [path, methods] of Object.entries(spec.paths)) {
		for (const [method, operation] of Object.entries(methods)) {
			const { operationId, summary, description } = operation;
			// Unlisted operations remain available in Swagger and the SDK.
			if (
				'x-fontsource-visibility' in operation &&
				operation['x-fontsource-visibility'] === 'unlisted'
			) {
				continue;
			}
			if (operations.has(operationId)) {
				throw new Error(`Duplicate API operation: ${operationId}`);
			}

			operations.set(operationId, { path, method, summary, description });
		}
	}
	return operations;
}

function operationMdx(
	{ path, method, summary, description }: Operation,
	label = summary,
) {
	const endpoint = { method: method.toUpperCase(), path, label };
	return `---
title: ${JSON.stringify(summary)}
description: ${JSON.stringify(`${endpoint.method} ${path}`)}
endpoint: ${JSON.stringify(endpoint)}
---

import { ApiOperation } from '../../../app/components/docs/ApiOperation';

# ${summary}

${description}

## HTTP Request

<ApiOperation path="${path}" method="${method}" />
`;
}

function referenceFiles() {
	const operations = collectOperations();
	const files = new Map<string, string>();
	const pages = ['index'];
	const index = [
		'---',
		'title: All Endpoints',
		'description: Explore Fontsource API endpoints and try requests.',
		'---',
		'',
		"import { EndpointLink } from '../../../app/components/docs/EndpointLink';",
		'',
		'# All Endpoints',
		'',
		'Choose an endpoint to see its parameters and example responses. Select **Try in Playground** to send a request.',
	];
	for (const [group, entries] of Object.entries(sections)) {
		pages.push(`---${group}---`);
		// Keep old Web Assets bookmarks near the public file routes.
		if (group === 'Files and Downloads') {
			index.push('', '<span id="web-assets" className="docs-bookmark" />');
		}
		index.push('', `## ${group}`, '');
		for (const [id, label] of entries) {
			const operation = operations.get(id);
			if (!operation) {
				throw new Error(`Unknown or repeated API operation: ${id}`);
			}
			pages.push(id);
			files.set(`${id}.mdx`, operationMdx(operation, label));
			const { method, path, summary } = operation;
			index.push(
				`<EndpointLink method="${method.toUpperCase()}" href="${referenceUrl}/${id}" title={${JSON.stringify(summary)}} path="${path}" />`,
			);
			operations.delete(id);
		}
	}
	if (operations.size) {
		throw new Error(
			`Missing API reference groups for: ${[...operations.keys()].join(', ')}`,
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
	return files;
}

// Leave unchanged files alone so dev servers don't reload on every config read.
export function generateReference(directory: string) {
	const files = referenceFiles();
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
