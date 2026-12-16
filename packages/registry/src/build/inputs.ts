import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { getRegistryFamily, getRegistrySubset } from '@fontsource-utils/api';
import { z } from 'zod';

import { sha256 } from '../content.ts';
import { revisionSchema } from '../families/schema.ts';
import {
	IdSchema,
	type RegistryFamilyDetail,
	RegistryFamilyDetailSchema,
	RegistrySubsetSchema,
} from '../formats/views.ts';
import { fetchRegistryInput, registryRevision } from '../registry-client.ts';

type Subset = ReturnType<typeof RegistrySubsetSchema.parse>;
export type SubsetCache = Map<string, Promise<Subset>>;

const SnapshotSchema = z.object({
	revision: revisionSchema,
	families: z.array(RegistryFamilyDetailSchema),
	subsets: z.record(z.string(), RegistrySubsetSchema),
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
		return new Set<string>();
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
	directory: string,
	registryUrl: string,
	{ revision, definitions }: { revision?: string; definitions: SubsetCache },
) {
	IdSchema.parse(id);
	let family: RegistryFamilyDetail;
	let subsets: Record<string, Subset> = {};
	let frozen: string | undefined;
	try {
		frozen = await readFile(join(directory, 'snapshot.json'), 'utf8');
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
		const response = await fetchRegistryInput(url, {
			redirect: 'error',
			signal: AbortSignal.timeout(60_000),
		});
		if (!response.ok) {
			throw new Error(`${target}: ${response.status} ${response.statusText}`);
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
		const subset = RegistrySubsetSchema.parse(data);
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
		subsets = snapshot.subsets;
	} else {
		const data = await getRegistryFamily({ id, revision }, options);
		family = RegistryFamilyDetailSchema.parse(data);
		if (family.id !== id) {
			throw new Error(`Registry returned ${family.id} for ${id}`);
		}
		// Share reads within one run, but hash only this family's definitions in declaration order.
		for (const definition of requiredDefinitions(family)) {
			const key = `${registryUrl}/${revision}/${definition}`;
			const pending = definitions.get(key) ?? readSubset(definition);
			definitions.set(key, pending);
			subsets[definition] = await pending;
		}
	}
	if (!revision) {
		throw new Error('Invalid registry revision');
	}

	const snapshot = { revision, families: [family], subsets };
	// Metadata includes the source digests; defer downloading fonts until a build is needed.
	const required = new Set(
		[
			...(family.distribution.static ?? []),
			...(family.distribution.variable ?? []),
		].map((target) => target.source),
	);
	const sources = new Map<string, Uint8Array>();
	const loadSources = async (
		targets?: readonly { source: string }[],
	): Promise<BuildInputs> => {
		if (sources.size === required.size) {
			return { ...snapshot, sources };
		}
		if (!frozen) {
			await mkdir(join(directory, 'sources'), { recursive: true });
		}
		const selected =
			targets && !frozen ? targets.map((target) => target.source) : required;
		for (const hash of selected) {
			if (sources.has(hash)) {
				continue;
			}
			const source = family.sources.find((source) => source.sha256 === hash);
			if (!source) {
				throw new Error(`${id}: missing source ${hash}`);
			}
			const path = join(directory, 'sources', source.sha256);
			const bytes = frozen
				? await readFile(path)
				: new Uint8Array(
						await (
							await request(new URL(source.downloadUrl, registryUrl), false)
						).arrayBuffer(),
					);
			if (bytes.byteLength !== source.size || sha256(bytes) !== source.sha256) {
				throw new Error(
					`${id}: source integrity mismatch for ${source.sha256}`,
				);
			}
			if (!frozen) {
				await writeFile(path, bytes);
			}
			sources.set(source.sha256, bytes);
		}
		if (!frozen && sources.size === required.size) {
			// A complete snapshot is committed last; interrupted downloads are never replayed.
			await writeFile(
				join(directory, 'snapshot.json'),
				`${JSON.stringify(snapshot, null, 2)}\n`,
				{ flag: 'wx' },
			);
		}
		return { ...snapshot, sources };
	};
	return { ...snapshot, remote: !frozen, loadSources };
}
