import { IdSchema } from '../views.ts';

export function artifactMatrix(families: string[], requested: string[] = []) {
	const catalog = new Set(families);
	const selected = new Set(requested.length ? requested : catalog);
	if (!requested.length && selected.delete('unifontex')) {
		console.warn(
			'Skipping unifontex: its BASE table fails subsetting. Request it explicitly to retest.',
		);
	}
	const ids = [...selected].sort();
	for (const id of ids) {
		if (!IdSchema.safeParse(id).success || !catalog.has(id)) {
			throw new Error(`Invalid registry family: ${id}`);
		}
	}
	// Amortize setup for small selections; distribute adjacent families across runners.
	const groups: string[][] = Array.from(
		{ length: Math.min(16, Math.ceil(ids.length / 50)) },
		() => [],
	);
	for (const [i, id] of ids.entries()) {
		groups[i % groups.length].push(id);
	}
	return { include: groups.map((fonts, i) => ({ shard: i + 1, fonts })) };
}

// Manual maintenance builds use an existing snapshot, not a fresh archive.
if (import.meta.main) {
	const [revision, ...requested] = process.argv.slice(2);
	const response = await fetch(
		`https://api.fontsource.org/v1/registry/families?revision=${revision}`,
	);
	if (
		!response.ok ||
		response.headers.get('X-Registry-Revision') !== revision
	) {
		throw new Error(
			`Unable to resolve registry families at ${revision}: ${response.status}`,
		);
	}
	const families = (await response.json()) as { id: string }[];
	if (!families.length) {
		throw new Error('Empty registry catalog');
	}
	console.log(
		JSON.stringify(
			artifactMatrix(
				families.map(({ id }) => id),
				requested,
			),
		),
	);
}
