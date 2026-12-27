import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { describePackage } from '@fontsource-utils/formats/package-metadata';
import type { PreparedArtifact } from '@fontsource-utils/formats/prepared-artifacts';
import {
	packageText,
	renderStyles,
	writeAssets,
} from '@fontsource-utils/packager';
import { resolveFamily } from '@fontsource-utils/packager/download';
import { packagerIdentity } from '@fontsource-utils/packager/identity';
import { readObject } from '@fontsource-utils/packager/storage';
import {
	artifactIdentity,
	processorIdentities,
} from '@fontsource-utils/registry/artifacts';
import { forEachConcurrent } from '@fontsource-utils/registry/concurrency';
import { checkFont } from '@fontsource-utils/registry/font-check';
import {
	loadBuildSnapshot,
	type SubsetCache,
} from '@fontsource-utils/registry/inputs';
import {
	PROFILE,
	preparedMetadata,
} from '@fontsource-utils/registry/prepared-output';
import { registryOrigin } from '@fontsource-utils/registry-client';

// Resolve every declared scope against one snapshot. A current preview pointer may
// still describe yesterday's processor or a family whose latest refresh failed.
export async function releaseRegistry(revision: string) {
	const { processor } = await processorIdentities();
	const packager = await packagerIdentity();
	const definitions: SubsetCache = new Map();
	async function resolve(id: string) {
		const snapshot = await loadBuildSnapshot(id, {
			revision,
			definitions,
		});
		const metadata = preparedMetadata(snapshot.family);
		const artifact = artifactIdentity(processor, snapshot);
		const outputs = await resolveFamily(id, artifact);
		for (const output of outputs) {
			if (
				output.profile !== PROFILE ||
				!isDeepStrictEqual(output.metadata, metadata)
			) {
				throw new Error(
					`${id}: prepared output does not match the registry snapshot`,
				);
			}
		}
		return outputs;
	}
	return {
		resolve,
		registry: {
			registryRevision: revision,
			processor,
			packager,
			profile: PROFILE,
		} as const,
	};
}

// The sealed tarball must match the hash computed from the pinned file digests.
export async function writeCandidate(
	out: string,
	output: PreparedArtifact,
	version: string,
	publishHash: string,
) {
	const { metadata: family, manifest, kind, id, artifact } = output;
	const directory = join(out, kind, id);
	const metadata = describePackage(family, manifest);
	await writeAssets(directory, [
		...packageText({
			displayName: family.displayName,
			metadata,
			manifest,
			artifact,
			license: family.license.id,
			version,
			publishHash,
		}),
		...renderStyles(manifest),
		{ filename: 'LICENSE', content: family.license.text },
	]);
	await forEachConcurrent(
		output.files.filter((file) => file.path.endsWith('.woff2')),
		async (file) => {
			const content = await readObject(file, new URL(file.url, registryOrigin));
			await checkFont(content, file.path);
			await writeAssets(directory, [{ filename: file.path, content }]);
		},
	);
	return { metadata, manifest, displayName: family.displayName };
}
