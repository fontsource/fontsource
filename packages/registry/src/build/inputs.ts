import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
	ApiError,
	getRegistryFamily,
	getRegistrySubset,
} from '@fontsource-utils/api';
import {
	requiredDefinitions,
	selectDefinitions,
} from '@fontsource-utils/distribution';
import { sha256 } from '@fontsource-utils/formats/content';
import { RevisionSchema } from '@fontsource-utils/formats/registry';
import {
	IdSchema,
	type RegistryFamilyDetail,
	RegistryFamilyDetailSchema,
	StoredSubsetSchema,
} from '@fontsource-utils/formats/views';
import {
	fetchRegistryInput,
	registryOrigin,
} from '@fontsource-utils/registry-client';
import { z } from 'zod';

import { registryRevision } from '../artifact-catalog.ts';
import { readJsonIfExists, snapshotSourcePath } from '../shared.ts';

type Subset = ReturnType<typeof StoredSubsetSchema.parse>;
export type SubsetCache = Map<string, Promise<Subset>>;

const SnapshotSchema = z.object({
	revision: RevisionSchema,
	families: z.array(RegistryFamilyDetailSchema),
	subsets: z.record(z.string(), StoredSubsetSchema),
});

export interface BuildInputs {
	family: RegistryFamilyDetail;
	subsets: Record<string, Subset>;
}

// Keep editorial copy in the catalog view, not in immutable font artifacts.
export function buildFamily(family: RegistryFamilyDetail) {
	const { deprecation: _deprecation, ...metadata } = family;
	if (family.provider !== 'fontsource') {
		return metadata;
	}
	const { content: _content, ...inputs } = metadata;
	return inputs;
}

export async function writeBuildSnapshot(
	directory: string,
	{ revision, family, subsets }: BuildInputs & { revision: string },
	sources: ReadonlyMap<string, Uint8Array>,
) {
	await mkdir(join(directory, 'sources'), { recursive: true });
	for (const [hash, bytes] of sources) {
		await writeFile(snapshotSourcePath(directory, hash), bytes);
	}
	// Commit the compatible on-disk shape last; never replay interrupted downloads.
	const snapshot = { revision, families: [family], subsets };
	await writeFile(
		join(directory, 'snapshot.json'),
		`${JSON.stringify(snapshot, null, 2)}\n`,
		{ flag: 'wx' },
	);
}

export function frozenSnapshot(id: string, data: unknown, revision?: string) {
	const frozen = SnapshotSchema.parse(data);
		if (revision && revision !== frozen.revision) {
			throw new Error('Frozen inputs use a different revision');
		}
		
		const match = frozen.families.find((entry) => entry.id === id);
		if (!match) {
			throw new Error(
				`${id} is not in the frozen inputs; use a new --inputs directory`,
			);
		}
		const family = match;
		const subsets = selectDefinitions(
			family,
			frozen.subsets,
			(key) =>
				new Error(
					`${id}: missing or mismatched frozen definition ${key}; use a new --inputs directory`,
				),
		);
	return { revision: frozen.revision, family: buildFamily(family), subsets };
}

/** Freeze metadata at one revision and verify the exact source bytes on every build. */
export async function loadBuildSnapshot(
	id: string,
	{
		directory,
		revision,
		definitions,
	}: {
		directory?: string;
		revision?: string;
		definitions: SubsetCache;
	},
) {
	IdSchema.parse(id);
	let family: RegistryFamilyDetail;
	let subsets: Record<string, Subset>;
	const frozen = directory ? await readJsonIfExists(join(directory, 'snapshot.json')) : undefined;
	const request = async (url: URL | Request, metadata: boolean) => {
		const target = url instanceof URL ? url : new URL(url.url);
		if (target.origin !== registryOrigin) {
			throw new Error('Unexpected registry origin');
		}
		const response = await fetchRegistryInput(url, { redirect: 'error' });
		if (!response.ok) {
			throw new ApiError(
				response,
				`${target}: ${response.status} ${response.statusText}`,
			);
		}
		if (metadata) {
			revision = registryRevision(response, revision);
		}
		return response;
	};
	const options = {
		baseUrl: registryOrigin,
		fetch: (input: RequestInfo | URL) => request(new Request(input), true),
	};

	const readSubset = async (definition: string) => {
		const data = await getRegistrySubset({ id: definition, revision }, options);
		const subset = StoredSubsetSchema.parse(data);
		if (subset.id !== definition) {
			throw new Error(`Registry returned ${subset.id} for ${definition}`);
		}
		return subset;
	};

	if (frozen !== undefined) {
		({ family, subsets, revision } = frozenSnapshot(id, frozen, revision));
	} else {
		subsets = {};
		const data = await getRegistryFamily({ id, revision }, options);
		family = RegistryFamilyDetailSchema.parse(data);
		if (family.id !== id) {
			throw new Error(`Registry returned ${family.id} for ${id}`);
		}
		// Share reads within one run, but hash only this family's definitions in declaration order.
		for (const definition of requiredDefinitions(family)) {
			const key = `${revision}/${definition}`;
			const pending =
				definitions.get(key) ??
				readSubset(definition).catch((error) => {
					definitions.delete(key);
					throw error;
				});
			definitions.set(key, pending);
			subsets[definition] = await pending;
		}
	}
	if (!revision) {
		throw new Error('Invalid registry revision');
	}

	const snapshot = { revision, family: buildFamily(family), subsets };
	const distributed = [
		...(family.distribution.static ?? []),
		...(family.distribution.variable ?? []),
	];
	// Metadata includes the source digests; defer downloading fonts until a build is needed.
	// Local reproduction freezes all originals together. Shards only need
	// the targets for cache misses and retain shared sources in memory.
	const sources = new Map<string, Uint8Array>();
	const loadSources = async (targets: readonly { source: string }[]) => {
		if (directory && sources.size) {
			return sources;
		}
		const selected = directory ? distributed : targets;
		for (const { source: hash } of selected) {
			if (sources.has(hash)) {
				continue;
			}
			const source = family.sources.find((source) => source.sha256 === hash);
			if (!source) {
				throw new Error(`${id}: missing source ${hash}`);
			}
			const bytes =
				frozen && directory
					? await readFile(snapshotSourcePath(directory, hash))
					: await (
							await request(new URL(source.downloadUrl, registryOrigin), false)
						).bytes();
			if (bytes.byteLength !== source.size || sha256(bytes) !== source.sha256) {
				throw new Error(
					`${id}: source integrity mismatch for ${source.sha256}`,
				);
			}
			sources.set(source.sha256, bytes);
		}
		if (directory && !frozen) {
			await writeBuildSnapshot(directory, snapshot, sources);
		}
		return sources;
	};

	return { ...snapshot, loadSources };
}
