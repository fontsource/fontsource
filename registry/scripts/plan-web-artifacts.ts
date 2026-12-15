import { loadArtifactCatalog } from './artifact-catalog.ts';

const [pinned, ...requested] = process.argv.slice(2);
const { revision, catalog, eligible } = await loadArtifactCatalog(
	'https://api.fontsource.org',
	pinned || undefined,
);
for (const id of requested) {
	if (!catalog.has(id)) {
		throw new Error(`Invalid registry family: ${id}`);
	}
}

// Keep small batches together and spread adjacent families across runners.
const ids = requested.length ? [...new Set(requested)] : eligible;
const include = Array.from(
	{ length: Math.min(16, Math.ceil(ids.length / 50)) },
	(_, i) => ({ shard: i + 1, fonts: [] as string[] }),
);
for (const [i, id] of ids.sort().entries()) {
	include[i % include.length].fonts.push(id);
}
console.log(`revision=${revision}`);
console.log(`matrix=${JSON.stringify({ include })}`);
