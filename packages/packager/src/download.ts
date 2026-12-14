import { join } from 'node:path';

import type { FontBuildResult } from '@fontsource-utils/core';

import {
	type PreparedArtifact,
	PreparedArtifactSchema,
} from '../../../api/shared/prepared-artifacts.ts';
import { renderStyles, writeAssets, writePackage } from './render/package.ts';
import { forEachInBatches, readObject, stage } from './storage.ts';

export const registryUrl = 'https://api.fontsource.org';

// Pin the second scope to the first, even if discovery changes between requests.
async function resolveFamily(id: string, origin: string, pinned?: string) {
	const artifacts: PreparedArtifact[] = [];
	const kinds = ['static', 'variable'] as const;
	for (const kind of kinds) {
		const url = new URL(
			`/v1/registry/families/${id}/artifacts/${kind}`,
			origin,
		);
		if (pinned) {
			url.searchParams.set('artifact', pinned);
		}
		const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
		if (response.status === 404) {
			continue;
		}
		if (!response.ok) {
			throw new Error(`${id}: artifact request failed (${response.status})`);
		}
		const artifact = PreparedArtifactSchema.parse(await response.json());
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

function writePreparedText(out: string, artifact: PreparedArtifact) {
	return writePackage(
		join(out, artifact.kind, artifact.id),
		artifact.metadata,
		{ ...artifact.manifest, fonts: [], css: renderStyles(artifact.manifest) },
		artifact.kind === 'variable',
		artifact,
	);
}

async function downloadPackage(
	out: string,
	artifact: PreparedArtifact,
	origin: string,
) {
	const directory = join(out, artifact.kind, artifact.id);
	const css: FontBuildResult['css'] = [];
	await forEachInBatches(artifact.files, async (file) => {
		const bytes = await readObject(file, new URL(file.url, origin));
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
	{
		out,
		textOnly,
		origin = registryUrl,
		pinned,
	}: { out: string; textOnly: boolean; origin?: string; pinned?: string },
) {
	return stage(out, async (temporary) => {
		const write = textOnly ? writePreparedText : downloadPackage;
		const build = async (id: string) => {
			for (const artifact of await resolveFamily(id, origin, pinned)) {
				await write(temporary, artifact, origin);
			}
		};
		// Batch reviews by family, but binary downloads by file to bound memory.
		if (textOnly) {
			return forEachInBatches(ids, build);
		}
		for (const id of ids) {
			await build(id);
		}
	});
}
