const registry = 'https://api.fontsource.org/v1/registry';
const pointer = await fetch(`${registry}/revision`);
if (!pointer.ok) {
	throw new Error(`Registry pointer: ${pointer.status}`);
}
const { revision } = await pointer.json();
if (typeof revision !== 'string' || !/^[0-9a-f]{40}$/.test(revision)) {
	throw new Error('Invalid registry revision');
}
const response = await fetch(`${registry}/families?revision=${revision}`);
if (!response.ok) {
	throw new Error(`Registry families: ${response.status}`);
}
if (response.headers.get('X-Registry-Revision') !== revision) {
	throw new Error(`Catalog does not match registry pointer ${revision}`);
}
const catalog = new Set((await response.json()).map(({ id }) => id));
const requested = process.argv.slice(2);
const selected = new Set(requested.length ? requested : catalog);
if (!requested.length && selected.delete('unifontex')) {
	console.warn(
		'Skipping unifontex in catalog builds: its BASE table fails subsetting. Request it explicitly to retest.',
	);
}
const ids = [...selected].sort();
if (!ids.length) {
	throw new Error('Empty registry catalog');
}
for (const id of ids) {
	if (
		typeof id !== 'string' ||
		!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) ||
		!catalog.has(id)
	) {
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
