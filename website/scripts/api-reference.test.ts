import { mkdtempDisposableSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import spec from '@fontsource-utils/api/openapi.json';
import { expect, it } from 'vitest';

import { generateReference } from './api-reference';

it('lists each public operation once, in sidebar order, with searchable endpoint metadata', () => {
	using directory = mkdtempDisposableSync(join(tmpdir(), 'api-reference-'));
	generateReference(directory.path);
	const read = (file: string) =>
		readFileSync(join(directory.path, file), 'utf8');
	const { pages }: { pages: string[] } = JSON.parse(read('meta.json'));
	const links = Array.from(
		read('index.mdx').matchAll(/href="\/docs\/api\/reference\/(\w+)"/g),
		([, id]) => id,
	);
	expect(links).toEqual(
		pages.slice(1).filter((page) => !page.startsWith('---')),
	);
	const ids = Object.values(spec.paths)
		.flatMap((methods) => Object.values(methods))
		.filter(
			(operation) =>
				!('x-fontsource-visibility' in operation) ||
				operation['x-fontsource-visibility'] !== 'unlisted',
		)
		.map(({ operationId }) => operationId);
	expect(links.sort()).toEqual(ids.sort());
	expect(read('listRegistryFamilySources.mdx')).toContain(
		'endpoint: {"method":"GET","path":"/v1/registry/families/{id}/sources","label":"Family Sources"}',
	);
});
