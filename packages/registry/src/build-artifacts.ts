import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import { createFontContext, type FontContext } from '@fontsource-utils/core';
import { compileFamily, planFamily } from '@fontsource-utils/distribution';
import {
	type PackageKind,
	packageKinds,
} from '@fontsource-utils/formats/package-kinds';
import {
	type PreparedArtifact,
	packageViewKey,
	preparedArtifactPrefix,
} from '@fontsource-utils/formats/prepared-artifacts';
import { isTransientRegistryError } from '@fontsource-utils/registry-client';
import { logger } from '@fontsource-utils/telemetry/logger';

import {
	artifactIdentity,
	compilationIdentity,
	processorIdentities,
} from './artifacts/identity.ts';
import { loadBuildSnapshot, type SubsetCache } from './build/inputs.ts';
import { artifactJson, preparedOutput } from './build/prepared-output.ts';
import { snapshotSourcePath } from './shared.ts';

export { artifactIdentity, processorIdentities } from './artifacts/identity.ts';

export type ArtifactBuildOptions =
	| { inputs: string; out: string; revision?: string }
	| { stage: string; revision: string; base?: string }
	| { force: true; revision: string };

export const buildStats = () => ({
	compiled: 0,
	reused: 0,
	complete: 0,
	failed: 0,
});

const SHARD_FAILURE_LIMIT = 5;

class FamilyArtifactError extends Error {
	readonly kind: PackageKind;
	readonly stage: 'compile' | 'prepare';
	constructor(
		id: string,
		kind: FamilyArtifactError['kind'],
		stage: FamilyArtifactError['stage'],
		{ cause }: ErrorOptions,
	) {
		super(`${id}: ${kind} build failed: ${cause}`, { cause });
		this.kind = kind;
		this.stage = stage;
	}
}

async function writeLocal(
	out: string,
	{ manifest, assets, view }: ReturnType<typeof preparedOutput>,
) {
	const directory = join(
		out,
		preparedArtifactPrefix(manifest.id, manifest.kind, manifest.artifact),
	);
	for (const { filename, content } of assets) {
		const path = join(directory, filename);
		await mkdir(dirname(path), { recursive: true });
		await writeFile(path, content);
	}
	const summary = join(out, packageViewKey(view.hash));
	await mkdir(dirname(summary), { recursive: true });
	await writeFile(summary, view.body);
	await writeFile(join(directory, 'manifest.json'), artifactJson(manifest));
}

export function buildArtifacts(
	ids: string[],
	options: ArtifactBuildOptions,
	stats = buildStats(),
) {
	return build(ids, options, stats);
}

// One local verification run shares tooling, never build results or storage decisions.
export async function localArtifactBuilder(inputs: string) {
	const identities = await processorIdentities();
	return {
		readOriginal: ({ id, metadata }: PreparedArtifact) =>
			readFile(snapshotSourcePath(join(inputs, id), metadata.previewSource)),
		build: (id: string, out: string) =>
			build([id], { inputs, out }, buildStats(), identities),
	};
}

async function build(
	ids: string[],
	options: ArtifactBuildOptions,
	stats: ReturnType<typeof buildStats>,
	identities?: Awaited<ReturnType<typeof processorIdentities>>,
): Promise<PreparedArtifact[]> {
	if (!ids.length) {
		throw new Error('Specify at least one family');
	}
	const local = 'out' in options;
	const stage = 'stage' in options;
	const storage = local ? undefined : await import('./artifacts/storage.ts');
	const force = 'force' in options;
	const base = force ? options.revision : stage ? options.base : undefined;
	const previous = base ? await storage?.baseline(base) : undefined;
	if (force && ids.some((id) => !previous?.[id])) {
		throw new Error('Rebuild requires live family IDs');
	}
	let revision = options.revision;
	const { compiler, processor } = identities ?? (await processorIdentities());
	const definitions: SubsetCache = new Map();
	const completed: PreparedArtifact[] = [];
	const pointers: Record<string, string> = {};
	const failed: string[] = [];
	let context: FontContext | undefined;
	try {
		for (const id of [...new Set(ids)].sort()) {
			try {
				const snapshot = await loadBuildSnapshot(id, {
					directory: local ? resolve(options.inputs, id) : undefined,
					revision,
					definitions,
				});
				revision ??= snapshot.revision;
				const { family } = snapshot;
				const artifact = artifactIdentity(processor, snapshot);
				if (force && previous?.[id] !== artifact) {
					throw new Error(`${id}: cannot rebuild a different live artifact`);
				}
				for (const kind of packageKinds) {
					if (!family.distribution[kind]) {
						continue;
					}
					if (
						stage &&
						(await storage?.complete(
							preparedArtifactPrefix(id, kind, artifact),
						))
					) {
						stats.complete++;
						continue;
					}
					const plan = planFamily(family, snapshot.subsets, kind);
					const { compilation } = plan;
					const key = compilationIdentity(compiler, compilation);
					const reused =
						stage && previous?.[id]
							? await storage?.reuse(previous[id], id, kind, key)
							: undefined;
					let result:
						| PreparedArtifact
						| Awaited<ReturnType<typeof compileFamily>>;
					if (reused) {
						result = reused;
					} else {
						try {
							const sources = await snapshot.loadSources(compilation.targets);
							context ??= createFontContext();
							result = await compileFamily(context, compilation, sources);
						} catch (cause) {
							throw new FamilyArtifactError(id, kind, 'compile', { cause });
						}
						if (result.unsupportedColor) {
							logger.warn('No safe color font alternative for these subsets', {
								operation: 'registry.build',
								fontId: id,
								kind,
								subsets: result.unsupportedColor.join(', '),
							});
						}
					}
					let output: ReturnType<typeof preparedOutput>;
					try {
						output = preparedOutput(family, plan, artifact, result);
					} catch (cause) {
						throw new FamilyArtifactError(id, kind, 'prepare', { cause });
					}
					if (storage) {
						await storage.upload(output, key);
					} else if (local) {
						await writeLocal(options.out, output);
					}
					stats[reused ? 'reused' : 'compiled']++;
					completed.push(output.manifest);
				}
				pointers[id] = artifact;
			} catch (error) {
				stats.failed++;
				const details =
					error instanceof FamilyArtifactError
						? { reason: 'family-build', kind: error.kind, stage: error.stage }
						: storage && error instanceof storage.ImmutableConflict
							? { reason: 'immutable-conflict' }
							: stage && isTransientRegistryError(error)
								? { reason: 'transient' }
								: undefined;
				if (ids.length === 1 || !details) {
					throw error;
				}
				logger.error(error, {
					operation: 'registry.build',
					fontId: id,
					...details,
				});
				failed.push(id);
				if (stage && failed.length >= SHARD_FAILURE_LIMIT) {
					break;
				}
			}
		}
	} finally {
		context?.destroy();
	}
	if (failed.length) {
		throw new Error(`Failed artifact families: ${failed.join(', ')}`);
	}
	if (stage) {
		await writeFile(options.stage, JSON.stringify(pointers));
	}
	return completed;
}
