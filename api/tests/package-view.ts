import { sha256 } from '@fontsource-utils/registry/content';
import { describePackage } from '@fontsource-utils/registry/package-metadata';
import { PackageOutputSchema } from '@fontsource-utils/registry/package-output';
import {
	packageViewKey,
	preparedArtifactPrefix,
} from '@fontsource-utils/registry/prepared-artifacts';
import { packageMetadata } from '@fontsource-utils/registry/testing/publication';

import { UPSTREAM_URLS } from '../worker/src/constants.ts';
import { testEnv } from './helpers.ts';

export async function seedView(
	id: string,
	version: string,
	variable: boolean,
	raw?: unknown,
	metadata?: unknown,
) {
	const manifest = raw ? PackageOutputSchema.parse(raw) : undefined;
	const kind = variable ? 'variable' : 'static';
	const name = (variable ? '@fontsource-variable/' : '@fontsource/') + id;
	const artifact = sha256(name + version);
	const manifestHash = sha256(JSON.stringify(manifest ?? null));
	const body = JSON.stringify({
		artifact,
		metadata:
			metadata ??
			(manifest &&
				describePackage(
					{ ...packageMetadata, id, family: manifest.family },
					manifest,
				)),
		manifestHash,
	});
	const fontsource = sha256(body);
	await testEnv.FONTS.put(packageViewKey(fontsource), body);
	if (manifest) {
		await testEnv.FONTS.put(
			`${preparedArtifactPrefix(id, kind, artifact)}/manifest.json`,
			JSON.stringify({
				schemaVersion: 1,
				id,
				kind,
				artifact,
				profile: 'web-1',
				manifest,
			}),
		);
	}
	return {
		[`${UPSTREAM_URLS.npmRegistry}/${name}/${version}`]: Response.json({
			name,
			version,
			fontsource,
		}),
	};
}
