import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
	buildVariableIndex,
	FontCatalogSchema,
	matchesCatalogSelection,
	type PublishedFamily,
} from '@fontsource-utils/formats/catalog';
import { sha256 } from '@fontsource-utils/formats/content';
import type { PublishedPackages } from '@fontsource-utils/formats/published-packages';
import { publicAxes } from '@fontsource-utils/formats/views';
import { writeJson } from '@fontsource-utils/registry/data';

import type { Registry } from './inputs.ts';

// Stage a content-addressed view. Only the workflow can promote its selection.
export async function stageViews(
	input: string,
	published: PublishedPackages,
	entries: Record<string, PublishedFamily | undefined>,
	axes: Registry['axes'],
) {
	const exportDirectory = join(input, 'api');
	const catalog = FontCatalogSchema.parse(entries);
	if (!matchesCatalogSelection(catalog, published)) {
		throw new Error('Catalog disagrees with the selected package versions');
	}
	await Promise.all([
		writeJson(join(exportDirectory, 'fonts.json'), catalog),
		writeJson(join(input, 'versions.json'), published),
		writeJson(
			join(exportDirectory, 'variable.json'),
			buildVariableIndex(catalog),
		),
		writeJson(join(exportDirectory, 'axis-registry.json'), publicAxes(axes)),
	]);
	const { putObject } = await import('@fontsource-utils/registry/storage');
	const body = Buffer.from(JSON.stringify(catalog));
	const hash = sha256(body);
	await putObject({
		key: `views/sha256/${hash}`,
		sha256: hash,
		size: body.length,
		contentType: 'application/json',
		read: async () => body,
	});
	await writeFile(
		join(input, 'selection.json'),
		JSON.stringify({ catalog: hash }),
	);
}
