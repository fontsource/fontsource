import { loadArtifactCatalog } from './artifact-catalog.ts';

const { revision, catalog, eligible } = await loadArtifactCatalog(
	'https://api.fontsource.org',
);
const requested = process.argv.slice(2);
const selected = new Set(requested.length ? requested : eligible);
const ids = [...selected].sort();
if (!ids.length) {
	throw new Error('Empty registry catalog');
}
for (const id of ids) {
	if (!catalog.has(id)) {
		throw new Error(`Invalid registry family: ${id}`);
	}
}
// Amortize setup for small selections; distribute adjacent families across runners.
const groups = Array.from(
	{ length: Math.min(16, Math.ceil(ids.length / 50)) },
	() => [],
);
for (const [i, id] of ids.entries()) {
	groups[i % groups.length].push(id);
}
const shards = groups.map((fonts, i) => ({ shard: i + 1, fonts }));
console.log(JSON.stringify({ revision, shards }));
