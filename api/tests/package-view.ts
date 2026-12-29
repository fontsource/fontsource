import { sha256 } from '@fontsource-utils/formats/content';
import { describePackage } from '@fontsource-utils/formats/package-metadata';
import { PackageOutputSchema } from '@fontsource-utils/formats/package-output';
import {
	packageViewKey,
	preparedArtifactPrefix,
} from '@fontsource-utils/formats/prepared-artifacts';
import {
	packageManifest,
	packageMetadata,
} from '@fontsource-utils/registry/testing/publication';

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

export function latinManifest(id: string, family: string, variable = false) {
	return {
		...packageManifest,
		family,
		faces: [
			{
				...packageManifest.faces[0],
				subset: 'latin',
				unicodeRange: 'U+0000-00FF',
				isVariable: variable,
				weight: variable ? '300 900' : 400,
				sources: [
					{
						filename: `${id}-latin-${variable ? 'full' : '400'}-normal.woff2`,
						format: 'woff2' as const,
					},
				],
			},
		],
	};
}

export function seedLatinView(id: string, family: string, variable = false) {
	return seedView(id, '6.0.0', variable, latinManifest(id, family, variable));
}
