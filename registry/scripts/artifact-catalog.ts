import {
	getRegistryRevision,
	listRegistryFamilies,
} from '@fontsource-utils/api';
import { z } from 'zod';

import { IdSchema } from '../views.ts';
import { fetchRegistryInput, registryRevision } from './registry-client.ts';
import { revisionSchema } from './schema.ts';

// UnifontEX's BASE table fails subsetting. Explicit maintenance retests remain possible.
export const isDefaultArtifact = (id: string) => id !== 'unifontex';

export async function fetchFamilyCatalog(origin: string, revision?: string) {
	let resolved: string | undefined;
	const families: unknown = await listRegistryFamilies(
		{ revision },
		{
			baseUrl: new URL(origin).origin,
			signal: AbortSignal.timeout(30_000),
			fetch: async (input) => {
				const response = await fetchRegistryInput(new Request(input));
				if (!response.ok) {
					throw new Error(`Registry families: ${response.status}`);
				}
				resolved = registryRevision(response, revision);
				return response;
			},
		},
	);
	if (!resolved) {
		throw new Error('Missing registry revision');
	}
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
		snapshot = await getRegistryRevision({
			baseUrl: new URL(origin).origin,
			signal: AbortSignal.timeout(30_000),
			fetch: async (input) => {
				const response = await fetchRegistryInput(new Request(input));
				if (!response.ok) {
					throw new Error(`Registry pointer: ${response.status}`);
				}
				return response;
			},
		});
	}
	const parsed = z.object({ revision: revisionSchema }).safeParse(snapshot);
	if (!parsed.success) {
		throw new Error('Invalid registry revision');
	}
	return fetchFamilyCatalog(origin, parsed.data.revision);
}
