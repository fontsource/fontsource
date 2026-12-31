import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
	buildVariableIndex,
	FontCatalogSchema,
	matchesCatalogSelection,
	type PublishedFamily,
} from '@fontsource-utils/formats/catalog';
import type { PublishedPackages } from '@fontsource-utils/formats/published-packages';
import { publicAxes } from '@fontsource-utils/formats/views';
import { writeJson } from '@fontsource-utils/registry/data';

import type { Registry } from './inputs.ts';
import type { Catalog } from './pairings/data.ts';
import { stagePairings } from './pairings/stage.ts';
import { stageView } from './stage-view.ts';

// Stage a content-addressed view. Only the workflow can promote its selection.
export async function stageViews(
	input: string,
	published: PublishedPackages,
	entries: Record<string, PublishedFamily | undefined>,
	axes: Registry['axes'],
	families: Catalog,
	languages: Registry['languages'],
	specimens: string,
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
	const [hash, pairings] = await Promise.all([
		stageView(catalog),
		stagePairings(families, languages, specimens),
	]);
	await writeFile(
		join(input, 'selection.json'),
		JSON.stringify({ catalog: hash, pairings }),
	);
}
