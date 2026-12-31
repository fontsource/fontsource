import {
	type FaceFamily,
	FontPairingsSchema,
	type PairingIndex,
	projectPairings,
} from '@fontsource-utils/formats/pairings';
import { forEachConcurrent } from '@fontsource-utils/registry/concurrency';
import { readJson } from '@fontsource-utils/registry/data';
import { logger } from '@fontsource-utils/telemetry/logger';
import { z } from 'zod';

import { stageView } from '../stage-view.ts';
import { compiler } from './compile.ts';
import {
	type Catalog,
	type Family,
	regionalScripts,
	scriptSamples,
} from './data.ts';
import { recipes } from './featured.ts';
import { editorial, roleMatch, tieKey } from './ranking.ts';
import { publicSamples } from './samples.ts';

// Maintain a common comparison pool. Every eligible family is an anchor;
// a new release needn't crowd out reviewed choices for unrelated families.
function companionPool(catalog: Catalog) {
	const seeds = new Set(
		[...recipes, ...editorial.filter((r) => r.decision === 'pin')].flatMap(
			(r) => [r.heading, r.body],
		),
	);
	const ids = new Set([...seeds].filter((id) => Object.hasOwn(catalog, id)));
	const families = Object.values(catalog);
	for (const script of Object.keys(scriptSamples)) {
		const choices = families
			.filter(
				(f) =>
					f.scripts[0] === script &&
					f.sheets['400.css'] &&
					(!regionalScripts.includes(script) ||
						Object.keys(f.sheets).filter((k) => /^\d+/.test(k)).length <= 3) &&
					roleMatch(f, 'body', 'Article') &&
					!seeds.has(f.id),
			)
			.sort((a, b) => tieKey(a.id) - tieKey(b.id) || a.id.localeCompare(b.id));
		for (const f of choices.slice(0, script === 'Latn' ? 8 : 2)) {
			ids.add(f.id);
		}
	}
	return Object.fromEntries(Array.from(ids, (id) => [id, catalog[id]]));
}

function publishedFace({
	id,
	name,
	versions,
	classifications,
	ranges,
	sheets,
}: Family): FaceFamily {
	return {
		id,
		name,
		versions,
		classifications,
		ranges,
		sheets: Object.fromEntries(
			Object.entries(sheets).map(([key, { weight, files }]) => [
				key,
				{ weight, files },
			]),
		),
	};
}

export async function stagePairings(
	catalog: Catalog,
	languages: Parameters<typeof publicSamples>[1],
	specimenPath: string,
) {
	const specimens = z
		.record(
			z.string(),
			z.object({
				title: z.string().optional(),
				paragraph: z.string().optional(),
			}),
		)
		.parse(await readJson(specimenPath));
	const pool = companionPool(catalog);
	const { compile, languages: samples } = compiler(
		pool,
		publicSamples(specimens, languages),
	);
	const companions = Object.fromEntries(
		Object.values(pool).map((f) => [f.id, publishedFace(f)]),
	);
	const ids = Object.keys(catalog).sort();
	const hashes: string[] = [];
	const index: PairingIndex = { families: {}, companions, samples };
	let withRecommendations = 0;
	await forEachConcurrent(
		[...ids.keys()],
		async (i) => {
			const family = catalog[ids[i]];
			const record = { ...compile(family), family: publishedFace(family) };
			// Exercise the same default response as the Worker before selecting the index.
			const page = FontPairingsSchema.parse(projectPairings(index, record, {}));
			if (page[page.defaultRole]?.companions.length) {
				withRecommendations++;
			}
			hashes[i] = await stageView(record);
		},
		8,
	);
	index.families = Object.fromEntries(ids.map((id, i) => [id, hashes[i]]));
	logger.info('Validated pairing responses', {
		operation: 'catalog.pairings',
		families: ids.length,
		withRecommendations,
	});
	return stageView(index);
}
