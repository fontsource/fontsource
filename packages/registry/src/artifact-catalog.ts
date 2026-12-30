import {
	getRegistryRevision,
	listRegistryFamilies,
} from '@fontsource-utils/api';
import type { DeprecationRegistry } from '@fontsource-utils/formats/family';
import { RevisionSchema } from '@fontsource-utils/formats/registry';
import {
	IdSchema,
	RegistryFamilyDetailSchema,
} from '@fontsource-utils/formats/views';
import { fetchRegistryInput } from '@fontsource-utils/registry-client';
import { z } from 'zod';

export function registryRevision(response: Response, expected?: string) {
	const revision = RevisionSchema.safeParse(
		response.headers.get('X-Registry-Revision'),
	);
	if (!revision.success || (expected && revision.data !== expected)) {
		throw new Error('Missing or mismatched registry revision');
	}
	return revision.data;
}

export async function liveRevision(baseUrl = 'https://api.fontsource.org') {
	const snapshot: unknown = await getRegistryRevision({
		baseUrl,
		fetch: (input) => fetchRegistryInput(new Request(input)),
	});
	const parsed = z.object({ revision: RevisionSchema }).safeParse(snapshot);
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
	const retired: DeprecationRegistry = {};
	for (const record of families) {
		const id = record?.id;
		if (!IdSchema.safeParse(id).success || catalog.has(id)) {
			throw new Error(`Invalid registry family: ${id}`);
		}
		catalog.add(id);
		const deprecation = RegistryFamilyDetailSchema.shape.deprecation.parse(
			record.deprecation,
		);
		if (deprecation?.retired) {
			const replacements = deprecation.replacements.map((target) => target.id);
			retired[id] = {
				retired: true,
				...(replacements.length && { replacements }),
			};
		}
	}
	return { revision, ids: [...catalog], retired };
}
