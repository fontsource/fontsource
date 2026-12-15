import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import {
	IdSchema,
	type RegistryFamilyDetail,
	RegistryFamilyDetailSchema,
	RegistrySubsetSchema,
} from '../../views.ts';
import { sha256 } from '../content.ts';
import { fetchRegistryInput } from '../registry-client.ts';

type Subset = ReturnType<typeof RegistrySubsetSchema.parse>;
export type SubsetCache = Map<string, Promise<Subset>>;

const SnapshotSchema = z.object({
	revision: z.string().regex(/^[0-9a-f]{40}$/),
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
function requiredDefinitions(family: RegistryFamilyDetail) {
	const { characters } = family.distribution;
	if (characters.type === 'all') return new Set<string>();
	const required = new Set(characters.subsets.map((subset) => subset.definition));
	if (characters.slicing) required.add(characters.slicing);
	return required;
}

const referencedSources = (family: RegistryFamilyDetail) => {
	const hashes = new Set(
		[
			...(family.distribution.static ?? []),
			...(family.distribution.variable ?? []),
		].map((target) => target.source),
	);
	return [...hashes].map((hash) => {
		const source = family.sources.find((source) => source.sha256 === hash);
		if (!source) throw new Error(`${family.id}: missing source ${hash}`);
		return source;
	});
};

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
		if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
	}

	const request = async (path: string, metadata: boolean) => {
		const url = new URL(path, registryUrl);
		if (url.origin !== new URL(registryUrl).origin)
			throw new Error('Unexpected registry origin');
		if (metadata && revision) url.searchParams.set('revision', revision);
		const response = await fetchRegistryInput(url, {
			redirect: 'error',
			signal: AbortSignal.timeout(60_000),
		});
		if (!response.ok)
			throw new Error(`${url}: ${response.status} ${response.statusText}`);
		if (metadata) {
			const resolved = response.headers.get('X-Registry-Revision');
			if (
				!resolved ||
				!/^[0-9a-f]{40}$/.test(resolved) ||
				(revision && resolved !== revision)
			) {
				throw new Error(`${url}: missing or mismatched registry revision`);
			}
			revision = resolved;
		}
		return response;
	};

	const readSubset = async (definition: string) => {
		const response = await request(`/v1/registry/subsets/${definition}`, true);
		const subset = RegistrySubsetSchema.parse(await response.json());
		if (subset.id !== definition)
			throw new Error(`Registry returned ${subset.id} for ${definition}`);
		return subset;
	};

	if (frozen) {
		const snapshot = SnapshotSchema.parse(JSON.parse(frozen));
		if (revision && revision !== snapshot.revision)
			throw new Error('Frozen inputs use a different revision');
		revision = snapshot.revision;
		const match = snapshot.families.find((entry) => entry.id === id);
		if (!match)
			throw new Error(`${id} is not in the frozen inputs; use a new --inputs directory`);
		family = match;
		subsets = snapshot.subsets;
	} else {
		const response = await request(`/v1/registry/families/${id}`, true);
		family = RegistryFamilyDetailSchema.parse(await response.json());
		if (family.id !== id)
			throw new Error(`Registry returned ${family.id} for ${id}`);
		// Share reads within one run, but hash only this family's definitions in declaration order.
		for (const definition of requiredDefinitions(family)) {
			const key = `${registryUrl}/${revision}/${definition}`;
			const pending = definitions.get(key) ?? readSubset(definition);
			definitions.set(key, pending);
			subsets[definition] = await pending;
		}
	}
	if (!revision || !/^[0-9a-f]{40}$/.test(revision))
		throw new Error('Invalid registry revision');

	const snapshot = { revision, families: [family], subsets };
	// Metadata includes the source digests; defer downloading fonts until a build is needed.
	const loadSources = async (): Promise<BuildInputs> => {
		if (!frozen) await mkdir(join(directory, 'sources'), { recursive: true });
		const sources = new Map<string, Uint8Array>();
		for (const source of referencedSources(family)) {
			const path = join(directory, 'sources', source.sha256);
			const bytes = frozen
				? await readFile(path)
				: new Uint8Array(await (await request(source.downloadUrl, false)).arrayBuffer());
			if (bytes.byteLength !== source.size || sha256(bytes) !== source.sha256) {
				throw new Error(`${id}: source integrity mismatch for ${source.sha256}`);
			}
			if (!frozen) await writeFile(path, bytes);
			sources.set(source.sha256, bytes);
		}
		if (!frozen) {
			// A complete snapshot is committed last; interrupted downloads are never replayed.
			await writeFile(
				join(directory, 'snapshot.json'),
				`${JSON.stringify(snapshot, null, 2)}\n`,
				{ flag: 'wx' },
			);
		}
		return { ...snapshot, sources };
	};
	return { ...snapshot, loadSources };
}
