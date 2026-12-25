import {
	getRegistryRevision,
	listRegistryFamilies,
} from '@fontsource-utils/api';
import { z } from 'zod';

import { revisionSchema } from './families/schema.ts';
import { IdSchema } from './formats/views.ts';
import { fetchRegistryInput, registryRevision } from './registry-client.ts';

// UnifontEX's BASE table fails subsetting. It has no live artifact to repair.
export const isDefaultArtifact = (id: string) => id !== 'unifontex';

export async function liveRevision(baseUrl = 'https://api.fontsource.org') {
	const snapshot: unknown = await getRegistryRevision({
		baseUrl,
		fetch: (input) => fetchRegistryInput(new Request(input)),
	});
	const parsed = z.object({ revision: revisionSchema }).safeParse(snapshot);
	if (!parsed.success) {
		throw new Error('Invalid registry revision');
	}
	return parsed.data.revision;
}

export async function loadArtifactCatalog(origin: string) {
	const baseUrl = new URL(origin).origin;
	const revision = await liveRevision(baseUrl);
	const families: unknown = await listRegistryFamilies(
		{ revision },
		{
			baseUrl,
			fetch: async (input) => {
				const response = await fetchRegistryInput(new Request(input));
				if (response.ok) {
					registryRevision(response, revision);
				}
				return response;
			},
		},
	);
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
		revision,
		catalog,
		eligible: [...catalog].filter(isDefaultArtifact),
	};
}
