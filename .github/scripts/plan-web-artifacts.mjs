import { appendFile } from 'node:fs/promises';

// Fetch once so every runner builds disjoint families from the same snapshot.
const catalogUrl = new URL('https://api.fontsource.org/v1/registry/families');
// The public catalog can be edge-cached for a day. Resolve current once per run,
// not from an earlier run's cache entry. Every shard then uses the exact revision.
const refresh = `${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}`;
catalogUrl.searchParams.set('refresh', refresh);
const response = await fetch(catalogUrl);
if (!response.ok) {
	throw new Error(`Registry families: ${response.status}`);
}
const revision = response.headers.get('X-Registry-Revision');
if (!/^[0-9a-f]{40}$/.test(revision ?? '')) {
	throw new Error('Missing or invalid registry revision');
}
const expected = process.env.ARCHIVE_REVISION;
if (expected && revision !== expected) {
	throw new Error(
		`Archive ${expected} is not current (registry returned ${revision}); refusing to update pointers`,
	);
}
const catalog = new Set((await response.json()).map(({ id }) => id));
const requested = (process.env.FONT_IDS ?? '').trim();
const selected = requested ? new Set(requested.split(/\s+/)) : new Set(catalog);
if (!requested && selected.delete('unifontex')) {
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
await appendFile(
	process.env.GITHUB_STEP_SUMMARY,
	`Code: \`${process.env.GITHUB_SHA}\`\n\nRegistry input: \`${revision}\`\n\nSelected ${ids.length} of ${catalog.size} families across ${groups.length} shards.\n`,
);
const matrix = {
	include: groups.map((group, i) => ({ shard: i + 1, fonts: group.join(' ') })),
};
await appendFile(
	process.env.GITHUB_OUTPUT,
	`revision=${revision}\nmatrix=${JSON.stringify(matrix)}\n`,
);
