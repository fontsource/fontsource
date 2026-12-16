import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import { createFontContext, type FontContext } from '@fontsource-utils/core';
import { consola } from 'consola';
import fastq from 'fastq';

import { fetchFamilyCatalog } from './artifact-catalog.ts';
import {
	artifactIdentity,
	compilationIdentity,
	processorIdentities,
} from './artifacts/identity.ts';
import { ArtifactConflict, createUploader } from './artifacts/storage.ts';
import { compileFamily, planFamily } from './build/family.ts';
import { loadBuildSnapshot, type SubsetCache } from './build/inputs.ts';
import { artifactJson, preparedOutput } from './build/prepared-output.ts';
import { sha256 } from './content.ts';
import {
	type PreparedArtifact,
	PreparedArtifactSchema,
	preparedArtifactPrefix,
} from './formats/prepared-artifacts.ts';
import { readJson } from './shared.ts';

export { artifactIdentity, processorIdentity } from './artifacts/identity.ts';

export interface ArtifactBuildOptions {
	inputs: string;
	out: string;
	registryUrl?: string;
	revision?: string;
	upload?: boolean;
	skipCurrent?: boolean;
	stage?: string;
	base?: string;
}

const readManifest = async (path: string) => {
	try {
		return PreparedArtifactSchema.parse(await readJson(path));
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
			return undefined;
		}
		throw error;
	}
};

class FamilyArtifactError extends Error {}

async function prepareFamily(
	getContext: () => FontContext,
	snapshot: Awaited<ReturnType<typeof loadBuildSnapshot>>,
	compiler: string,
	artifact: string,
	out: string,
	storage?: Awaited<ReturnType<typeof createUploader>>,
) {
	const [family] = snapshot.families;
	// Standalone builds always verify and freeze the complete source set.
	if (!storage || !snapshot.remote) {
		await snapshot.loadSources();
	}
	const { id } = family;
	const completed: PreparedArtifact[] = [];

	for (const kind of ['static', 'variable'] as const) {
		if (!family.distribution[kind]) {
			continue;
		}

		const prefix = preparedArtifactPrefix(id, kind, artifact);
		const directory = resolve(out, prefix);
		const plan = planFamily(family, snapshot.subsets, kind);
		const compilation = compilationIdentity(compiler, plan);
		const marker = join(directory, 'manifest.json');
		let manifest = await readManifest(marker);
		const reuse = !manifest
			? await storage?.reuse(id, kind, compilation)
			: undefined;
		if (!manifest) {
			try {
				const compiled =
					reuse?.prior ??
					(await compileFamily(
						getContext(),
						plan,
						await snapshot.loadSources(plan.targets),
					));
				const output = preparedOutput(family, kind, artifact, compiled);
				manifest = output.manifest;
				for (const { filename, content } of output.assets) {
					const path = join(directory, filename);
					await mkdir(dirname(path), { recursive: true });
					await writeFile(path, content);
				}
			} catch (cause) {
				throw new FamilyArtifactError(`${id}: ${kind} build failed: ${cause}`, {
					cause,
				});
			}
		}
		if (
			manifest.artifact !== artifact ||
			manifest.id !== id ||
			manifest.kind !== kind ||
			JSON.stringify(manifest.metadata) !== JSON.stringify(family)
		) {
			throw new FamilyArtifactError(`${id}: artifact identity mismatch`);
		}

		const files = fastq.promise(
			async (file: PreparedArtifact['files'][number]) => {
				const path = join(directory, file.path);
				const cached = reuse && file.path.endsWith('.woff2');
				const bytes = cached
					? await reuse.read(file.path)
					: await readFile(path);
				if (bytes.byteLength !== file.size || sha256(bytes) !== file.sha256) {
					throw new FamilyArtifactError(
						`${id}: artifact integrity mismatch for ${file.path}`,
					);
				}
				if (cached) {
					await mkdir(dirname(path), { recursive: true });
					await writeFile(path, bytes);
				}
				await storage?.upload(
					`${prefix}/${file.path}`,
					bytes,
					file.path.endsWith('.css') ? 'text/css; charset=utf-8' : 'font/woff2',
					file.sha256,
				);
			},
			8,
		);
		try {
			await Promise.all(manifest.files.map((file) => files.push(file)));
		} catch (error) {
			// Drop pending work and wait for in-flight writes before a retry.
			files.abort();
			await files.drained();
			throw error;
		}

		// Publish the manifest only after verifying all its files.
		const body = Buffer.from(artifactJson(manifest));
		await writeFile(marker, body);
		await storage?.upload(
			`${prefix}/manifest.json`,
			body,
			'application/json',
			sha256(body),
			compilation,
		);
		completed.push(manifest);
		consola.success(
			`[artifacts] Ready ${id} ${kind}: ${manifest.files.length} files`,
		);
	}

	return completed;
}

export async function buildArtifacts(
	ids: string[],
	options: ArtifactBuildOptions,
): Promise<PreparedArtifact[]> {
	if (options.stage && !options.upload) {
		throw new Error('--stage requires --upload');
	}
	const registryUrl = options.registryUrl ?? 'https://api.fontsource.org';
	let revision = options.revision;
	if (!ids.length) {
		const catalog = await fetchFamilyCatalog(registryUrl, revision);
		revision = catalog.revision;
		ids = catalog.eligible;
	}

	const definitions: SubsetCache = new Map();
	const { processor, compiler } = await processorIdentities();
	const storage = options.upload
		? await createUploader(options.base)
		: undefined;
	let context: FontContext | undefined;
	const getContext = () => {
		context ??= createFontContext();
		return context;
	};
	const completed: PreparedArtifact[] = [];
	const pointers: Record<string, string> = {};
	const failed: string[] = [];

	try {
		for (const id of [...new Set(ids)].sort()) {
			try {
				const snapshot = await loadBuildSnapshot(
					id,
					resolve(options.inputs, id),
					registryUrl,
					{ revision, definitions },
				);
				// Pin subsequent families to the first resolved snapshot too.
				revision ??= snapshot.revision;

				const artifact = artifactIdentity(processor, snapshot);
				if (
					options.skipCurrent &&
					(await storage?.complete(snapshot.families[0], artifact))
				) {
					pointers[id] = artifact;
					consola.info(`[artifacts] Already prepared ${id}`);
					continue;
				}

				const manifests = await prepareFamily(
					getContext,
					snapshot,
					compiler,
					artifact,
					options.out,
					storage,
				);
				completed.push(...manifests);

				// Discovery waits for every declared kind of the family.
				pointers[id] = artifact;
				if (!options.stage) {
					// Local discovery only. Uploads must never move the live catalog.
					const path = resolve(options.out, `prepared/${id}/current.json`);
					await mkdir(dirname(path), { recursive: true });
					await writeFile(path, artifactJson(artifact));
				}
			} catch (error) {
				if (
					ids.length === 1 ||
					!(
						error instanceof FamilyArtifactError ||
						error instanceof ArtifactConflict
					)
				) {
					throw error;
				}
				consola.error(error);
				failed.push(id);
			}
		}
	} finally {
		context?.destroy();
	}

	if (failed.length) {
		throw new Error(`Failed artifact families: ${failed.join(', ')}`);
	}

	// Only complete shards may hand off pointers.
	if (options.stage) {
		await writeFile(options.stage, JSON.stringify(pointers));
	}

	return completed;
}
