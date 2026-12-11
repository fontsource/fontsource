// Used by the pre-install CI planner as well as the npm release planner.
export async function loadArtifactCatalog(origin: string) {
	const registry = new URL('/v1/registry/', origin);
	const signal = AbortSignal.timeout(30_000);
	const pointer = await fetch(new URL('revision', registry), { signal });
	if (!pointer.ok) {
		throw new Error(`Registry pointer: ${pointer.status}`);
	}
	const { revision } = await pointer.json();
	if (typeof revision !== 'string' || !/^[0-9a-f]{40}$/.test(revision)) {
		throw new Error('Invalid registry revision');
	}
	const response = await fetch(
		new URL(`families?revision=${revision}`, registry),
		{ signal },
	);
	if (!response.ok) {
		throw new Error(`Registry families: ${response.status}`);
	}
	if (response.headers.get('X-Registry-Revision') !== revision) {
		throw new Error(`Catalog does not match registry pointer ${revision}`);
	}
	const records: { id: string }[] = await response.json();
	const catalog = new Set(records.map(({ id }) => id));
	for (const id of catalog) {
		if (typeof id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) {
			throw new Error(`Invalid registry family: ${id}`);
		}
	}
	// UnifontEX's BASE table fails subsetting. Keep explicit web retests possible.
	const eligible = [...catalog].filter((id) => id !== 'unifontex');
	return { revision, catalog, eligible };
}
