import type { FontContext } from '@fontsource-utils/core';

import {
	type PreparedArtifact,
	PreparedArtifactSchema,
	preparedArtifactUrl,
} from '../../../api/shared/prepared-artifacts.ts';
import { compareStrings, sha256 } from '../content.ts';
import { buildFamily } from './family.ts';
import type { BuildInputs } from './inputs.ts';

export const PROFILE = 'web-1';
export const artifactJson = (value: PreparedArtifact | string) =>
	`${JSON.stringify(value, null, 2)}\n`;

export async function buildPreparedOutput(
	context: FontContext,
	inputs: BuildInputs,
	kind: PreparedArtifact['kind'],
	artifact: string,
) {
	const [family] = inputs.families;
	const { id } = family;
	const result = await buildFamily(
		context,
		family,
		inputs,
		kind === 'variable',
	);
	const assets = [...result.fonts, ...result.css].sort((a, b) =>
		compareStrings(a.filename, b.filename),
	);
	const url = preparedArtifactUrl(id, kind, artifact);
	const manifest = PreparedArtifactSchema.parse({
		schemaVersion: 1,
		id,
		kind,
		artifact,
		profile: PROFILE,
		metadata: family,
		manifest: {
			schemaVersion: 1,
			family: family.family,
			sourceModified: family.sourceModified,
			faces: result.faces,
			entrypoints: result.entrypoints,
		},
		files: assets.map(({ filename, content }) => ({
			path: filename,
			size: Buffer.byteLength(content),
			sha256: sha256(content),
			url: `${url}/${filename}`,
		})),
	});
	return { assets, manifest };
}
