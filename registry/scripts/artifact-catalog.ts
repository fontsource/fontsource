import { z } from 'zod';

import { IdSchema } from '../views.ts';
import { fetchRegistryInput, registryRevision } from './registry-client.ts';
import { revisionSchema } from './schema.ts';

// UnifontEX's BASE table fails subsetting. Explicit maintenance retests remain possible.
export const isDefaultArtifact = (id: string) => id !== 'unifontex';

export async function fetchFamilyCatalog(origin: string, revision?: string) {
	const url = new URL('/v1/registry/families', origin);
	if (revision) {
		url.searchParams.set('revision', revision);
	}
	const response = await fetchRegistryInput(url, {
		signal: AbortSignal.timeout(30_000),
	});
	if (!response.ok) {
		throw new Error(`Registry families: ${response.status}`);
	}
	const resolved = registryRevision(response, revision);
	const families: unknown = await response.json();
	if (!Array.isArray(families) || !families.length) {
		throw new Error('Empty registry catalog');
	}
	const catalog = new Set<string>();
	for (const record of families) {
		const id = record?.id;
		if (!IdSchema.safeParse(id).success || catalog.has(id)) {
			throw new Error(`Invalid registry family: ${id}`);
		}
		catalog.add(id);
	}
	return {
		revision: resolved,
		catalog,
		eligible: [...catalog].filter(isDefaultArtifact),
	};
}

export async function loadArtifactCatalog(origin: string, pinned?: string) {
	let snapshot: unknown = { revision: pinned };
	if (pinned === undefined) {
		const pointer = await fetchRegistryInput(
			new URL('/v1/registry/revision', origin),
			{
				signal: AbortSignal.timeout(30_000),
			},
		);
		if (!pointer.ok) {
			throw new Error(`Registry pointer: ${pointer.status}`);
		}
		snapshot = await pointer.json();
	}
	const parsed = z.object({ revision: revisionSchema }).safeParse(snapshot);
	if (!parsed.success) {
		throw new Error('Invalid registry revision');
	}
	return fetchFamilyCatalog(origin, parsed.data.revision);
}
