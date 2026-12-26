import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
	ApiError,
	getRegistryFamily,
	getRegistrySubset,
} from '@fontsource-utils/api';
import { fetchRegistryInput } from '@fontsource-utils/registry-client';
import { z } from 'zod';

import { registryRevision } from '../artifact-catalog.ts';
import { sha256 } from '@fontsource-utils/formats/content';
import { RevisionSchema } from '@fontsource-utils/formats/registry';
import {
	IdSchema,
	type RegistryFamilyDetail,
	RegistryFamilyDetailSchema,
	StoredSubsetSchema,
} from '@fontsource-utils/formats/views';
import { automaticSubsets } from './family.ts';
import { effectiveSubsets } from './subsets.ts';

type Subset = ReturnType<typeof StoredSubsetSchema.parse>;
export type SubsetCache = Map<string, Promise<Subset>>;

const SnapshotSchema = z.object({
	revision: RevisionSchema,
	families: z.array(RegistryFamilyDetailSchema),
	subsets: z.record(z.string(), StoredSubsetSchema),
});

export interface BuildInputs {
	revision: string;
	families: RegistryFamilyDetail[];
	subsets: Record<string, Subset>;
	sources: Map<string, Uint8Array>;
}

// The archive and builder must hash the same definitions, in declaration order.
export function requiredDefinitions(family: RegistryFamilyDetail) {
	const { characters } = family.distribution;
	if (characters.type === 'all') {
		return automaticSubsets(family);
	}
	const required = new Set(
		characters.subsets.map((subset) => subset.definition),
	);
	if (characters.slicing) {
		required.add(characters.slicing);
	}
	return required;
}

/** Freeze metadata at one revision and verify the exact source bytes on every build. */
export async function loadBuildSnapshot(
	id: string,
	directory: string | undefined,
	registryUrl: string,
	{ revision, definitions }: { revision?: string; definitions: SubsetCache },
) {
	IdSchema.parse(id);
	let family: RegistryFamilyDetail;
	const subsets: Record<string, Subset> = {};
	let frozen: string | undefined;
	try {
		if (directory) {
			frozen = await readFile(join(directory, 'snapshot.json'), 'utf8');
		}
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
			throw error;
		}
	}

	const origin = new URL(registryUrl).origin;
	const request = async (url: URL | Request, metadata: boolean) => {
		const target = url instanceof URL ? url : new URL(url.url);
		if (target.origin !== origin) {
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
		baseUrl: origin,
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

	if (frozen) {
		const snapshot = SnapshotSchema.parse(JSON.parse(frozen));
		if (revision && revision !== snapshot.revision) {
			throw new Error('Frozen inputs use a different revision');
		}
		revision = snapshot.revision;
		const match = snapshot.families.find((entry) => entry.id === id);
		if (!match) {
			throw new Error(
				`${id} is not in the frozen inputs; use a new --inputs directory`,
			);
		}
		family = match;
		for (const key of requiredDefinitions(family)) {
			const subset = snapshot.subsets[key];
			if (subset?.id !== key) {
				throw new Error(
					`${id}: missing or mismatched frozen definition ${key}; use a new --inputs directory`,
				);
			}
			subsets[key] = subset;
		}
	} else {
		const data = await getRegistryFamily({ id, revision }, options);
		family = RegistryFamilyDetailSchema.parse(data);
		if (family.id !== id) {
			throw new Error(`Registry returned ${family.id} for ${id}`);
		}
		// Share reads within one run, but hash only this family's definitions in declaration order.
		for (const definition of requiredDefinitions(family)) {
			const key = `${registryUrl}/${revision}/${definition}`;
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

	const snapshot = { revision, families: [family], subsets };
	// Metadata includes the source digests; defer downloading fonts until a build is needed.
	// Local reproduction freezes all originals together. Shards only need
	// the targets for cache misses and retain shared sources in memory.
	const sources = new Map<string, Uint8Array>();
	const loadSources = async (targets: readonly { source: string }[]) => {
		if (directory && sources.size) {
			return sources;
		}
		const save = directory && !frozen;
		if (save) {
			await mkdir(join(directory, 'sources'), { recursive: true });
		}
		const selected = directory
			? [
					...(family.distribution.static ?? []),
					...(family.distribution.variable ?? []),
				]
			: targets;
		for (const { source: hash } of selected) {
			if (sources.has(hash)) {
				continue;
			}
			const source = family.sources.find((source) => source.sha256 === hash);
			if (!source) {
				throw new Error(`${id}: missing source ${hash}`);
			}
			const path = directory && join(directory, 'sources', source.sha256);
			const bytes =
				frozen && path
					? await readFile(path)
					: await (
							await request(new URL(source.downloadUrl, registryUrl), false)
						).bytes();
			if (bytes.byteLength !== source.size || sha256(bytes) !== source.sha256) {
				throw new Error(
					`${id}: source integrity mismatch for ${source.sha256}`,
				);
			}
			if (path && !frozen) {
				await writeFile(path, bytes);
			}
			sources.set(source.sha256, bytes);
		}
		if (save) {
			// A complete snapshot is committed last; interrupted downloads are never replayed.
			await writeFile(
				join(directory, 'snapshot.json'),
				`${JSON.stringify(snapshot, null, 2)}\n`,
				{ flag: 'wx' },
			);
		}
		return sources;
	};
	// Freeze the upstream definitions, not the coverage derived by this build.
	return { ...snapshot, subsets: effectiveSubsets(family, subsets), loadSources };
}
