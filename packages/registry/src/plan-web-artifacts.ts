import { loadArtifactCatalog } from './artifact-catalog.ts';

// Keep small batches together and spread adjacent families across runners.
export function artifactMatrix(ids: string[]) {
	const include = Array.from(
		{ length: Math.min(16, Math.ceil(ids.length / 50)) },
		(_, i) => ({ shard: i + 1, fonts: [] as string[] }),
	);
	for (const [i, id] of ids.sort().entries()) {
		include[i % include.length].fonts.push(id);
	}
	return { include };
}

export async function planArtifacts(revision: string, requested: string[]) {
	const { catalog, eligible } = await loadArtifactCatalog(
		'https://api.fontsource.org',
		revision,
	);
	for (const id of requested) {
		if (!catalog.has(id)) {
			throw new Error(`Invalid registry family: ${id}`);
		}
	}
	const ids = requested.length ? [...new Set(requested)] : eligible;
	return artifactMatrix(ids);
}
