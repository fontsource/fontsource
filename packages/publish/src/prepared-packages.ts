import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { packageName } from '@fontsource-utils/packager';
import {
	registryUrl,
	resolveFamily,
	writePreparedText,
} from '@fontsource-utils/packager/download';
import {
	packagerIdentity,
	preparedPackageHash,
} from '@fontsource-utils/packager/identity';
import { forEachConcurrent } from '@fontsource-utils/packager/storage';
import {
	artifactIdentity,
	processorIdentity,
} from '@fontsource-utils/registry/artifacts';
import {
	loadBuildSnapshot,
	type SubsetCache,
} from '@fontsource-utils/registry/inputs';
import { PROFILE } from '@fontsource-utils/registry/prepared-output';

// Resolve every declared scope against one snapshot. A current preview pointer may
// still describe yesterday's processor or a family whose latest refresh failed.
export async function prepareRegistryPackages(
	ids: string[],
	revision: string,
	out: string,
) {
	const processor = await processorIdentity();
	const packager = await packagerIdentity();
	const definitions: SubsetCache = new Map();
	const scopes = new Map<string, { artifact: string; hash: string }>();
	// Each family reads its snapshot and pinned manifests before binary downloads.
	await forEachConcurrent(
		ids,
		async (id) => {
			const snapshot = await loadBuildSnapshot(
				id,
				join(out, 'snapshots', id),
				registryUrl,
				{ revision, definitions },
			);
			const [family] = snapshot.families;
			const artifact = artifactIdentity(processor, snapshot);
			const outputs = await resolveFamily(id, artifact);
			for (const output of outputs) {
				if (
					output.profile !== PROFILE ||
					!isDeepStrictEqual(output.metadata, family)
				) {
					throw new Error(
						`${id}: prepared output does not match the registry snapshot`,
					);
				}
				const name = packageName(id, output.kind === 'variable');
				scopes.set(name, {
					artifact,
					hash: preparedPackageHash(family, output),
				});
				await writePreparedText(out, output);
			}
		},
		3,
	);
	return {
		registry: {
			registryRevision: revision,
			processor,
			packager,
			profile: PROFILE,
		} as const,
		scopes,
	};
}
