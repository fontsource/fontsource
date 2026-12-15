import { IdSchema } from '../views.ts';
import { fetchRegistryInput } from './registry-client.ts';

// UnifontEX's BASE table fails subsetting. Explicit maintenance retests remain possible.
export const isDefaultArtifact = (id: string) => id !== 'unifontex';

async function fetchFamilyCatalog(origin: string, revision?: string) {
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
	const resolved = response.headers.get('X-Registry-Revision');
	if (
		!resolved ||
		!/^[0-9a-f]{40}$/.test(resolved) ||
		(revision && resolved !== revision)
	) {
		throw new Error('Missing or mismatched registry revision');
	}
	const families: unknown = await response.json();
	if (!Array.isArray(families) || !families.length) {
		throw new Error('Empty registry catalog');
	}
	return { revision: resolved, families };
}

export async function loadArtifactCatalog(origin: string, pinned?: string) {
	let revision: unknown = pinned;
	if (revision === undefined) {
		const pointer = await fetchRegistryInput(
			new URL('/v1/registry/revision', origin),
			{
				signal: AbortSignal.timeout(30_000),
			},
		);
		if (!pointer.ok) {
			throw new Error(`Registry pointer: ${pointer.status}`);
		}
		const value: unknown = await pointer.json();
		revision =
			value && typeof value === 'object' && 'revision' in value
				? value.revision
				: undefined;
	}
	if (typeof revision !== 'string' || !/^[0-9a-f]{40}$/.test(revision)) {
		throw new Error('Invalid registry revision');
	}
	const { families } = await fetchFamilyCatalog(origin, revision);
	const catalog = new Set<string>();
	for (const record of families) {
		const id = record?.id;
		if (
			typeof id !== 'string' ||
			!IdSchema.safeParse(id).success ||
			catalog.has(id)
		) {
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
