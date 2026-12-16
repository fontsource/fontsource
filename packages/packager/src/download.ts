import { join } from 'node:path';

import { ApiError, getPreparedArtifact } from '@fontsource-utils/api';
import type { FontBuildResult } from '@fontsource-utils/core';
import {
	type PreparedArtifact,
	PreparedArtifactSchema,
} from '@fontsource-utils/registry/prepared-artifacts';

import { renderStyles, writeAssets, writePackage } from './render/package.ts';
import { forEachConcurrent, readObject, stage } from './storage.ts';

export const registryUrl = 'https://api.fontsource.org';

// Pin the second scope to the first, even if discovery changes between requests.
export async function resolveFamily(id: string, pinned?: string) {
	const artifacts: PreparedArtifact[] = [];
	const kinds = ['static', 'variable'] as const;
	for (const kind of kinds) {
		const data = await getPreparedArtifact(
			{ id, kind, artifact: pinned },
			{ signal: AbortSignal.timeout(30_000) },
		).catch((error: unknown) => {
			if (error instanceof ApiError) {
				if (error.status === 404) {
					return undefined;
				}
				throw new Error(`${id}: artifact request failed (${error.status})`, {
					cause: error,
				});
			}
			throw error;
		});
		if (data === undefined) {
			continue;
		}
		const artifact = PreparedArtifactSchema.parse(data);
		pinned ??= artifact.artifact;
		if (
			artifact.id !== id ||
			artifact.kind !== kind ||
			artifact.artifact !== pinned
		) {
			throw new Error(`${id}: artifact identity mismatch`);
		}
		artifacts.push(artifact);
	}
	if (!artifacts.length) {
		throw new Error(`${id}: no completed artifacts are available`);
	}
	for (const { metadata } of artifacts) {
		for (const kind of kinds) {
			if (
				Boolean(metadata.distribution[kind]?.length) !==
				artifacts.some((a) => a.kind === kind)
			) {
				throw new Error(
					`${id}: missing completed artifacts for a declared package kind`,
				);
			}
		}
	}
	return artifacts;
}

export function writePreparedText(out: string, artifact: PreparedArtifact) {
	return writePackage(
		join(out, artifact.kind, artifact.id),
		artifact.metadata,
		{ ...artifact.manifest, fonts: [], css: renderStyles(artifact.manifest) },
		artifact.kind === 'variable',
		artifact,
	);
}

async function downloadPackage(out: string, artifact: PreparedArtifact) {
	const directory = join(out, artifact.kind, artifact.id);
	const css: FontBuildResult['css'] = [];
	await forEachConcurrent(artifact.files, async (file) => {
		const bytes = await readObject(file, new URL(file.url, registryUrl));
		if (file.path.endsWith('.woff2')) {
			// Don't hold a full family of verified fonts in memory.
			await writeAssets(directory, [{ filename: file.path, content: bytes }]);
		} else {
			css.push({
				filename: file.path,
				content: new TextDecoder('utf-8', {
					fatal: true,
					ignoreBOM: true,
				}).decode(bytes),
			});
		}
	});
	await writePackage(
		directory,
		artifact.metadata,
		{ ...artifact.manifest, fonts: [], css },
		artifact.kind === 'variable',
		{ ...artifact, copyCss: true },
	);
}

export function downloadPackages(
	ids: string[],
	{ out, textOnly }: { out: string; textOnly: boolean },
) {
	return stage(out, async (temporary) => {
		const write = textOnly ? writePreparedText : downloadPackage;
		const build = async (id: string) => {
			for (const artifact of await resolveFamily(id)) {
				await write(temporary, artifact);
			}
		};
		// Batch reviews by family, but binary downloads by file to bound memory.
		if (textOnly) {
			return forEachConcurrent(ids, build);
		}
		for (const id of ids) {
			await build(id);
		}
	});
}
