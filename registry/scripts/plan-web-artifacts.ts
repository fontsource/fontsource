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

	// Keep small batches together and spread adjacent families across runners.
	const groups: string[][] = Array.from(
		{ length: Math.min(16, Math.ceil(ids.length / 50)) },
		() => [],
	);
	for (const [i, id] of ids.entries()) {
		groups[i % groups.length].push(id);
	}
	return { include: groups.map((fonts, i) => ({ shard: i + 1, fonts })) };
}

export async function fetchFamilyCatalog(
	registryUrl: string,
	revision?: string,
) {
	const url = new URL('/v1/registry/families', registryUrl);
	if (revision) {
		url.searchParams.set('revision', revision);
	}
	const response = await fetch(url);
	if (!response.ok) {
		throw new Error(`Registry families: ${response.status}`);
	}
	const resolved = response.headers.get('X-Registry-Revision');
	if (
		!resolved ||
		!/^[0-9a-f]{40}$/.test(resolved) ||
		(revision && resolved !== revision)
	) {
		throw new Error('Missing or mismatched registry revision');
	}

	const families = (await response.json()) as { id: string }[];
	return { revision: resolved, families };
}

// Maintenance builds use the live snapshot rather than staging a new one.
if (import.meta.main) {
	const [revision, ...requested] = process.argv.slice(2);
	if (!revision) {
		throw new Error('Specify a registry revision for maintenance builds');
	}

	const { families } = await fetchFamilyCatalog(
		'https://api.fontsource.org',
		revision,
	);
	if (!families.length) {
		throw new Error('Empty registry catalog');
	}

	const ids = families.map(({ id }) => id);
	console.log(JSON.stringify(artifactMatrix(ids, requested)));
}
