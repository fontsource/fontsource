import type { FontBuildResult } from '@fontsource-utils/core';
import { renderCSSAssets } from '@fontsource-utils/core/css';

import { compareStrings, sha256 } from '../content.ts';
import { packageOutput } from '../formats/package-output.ts';
import {
	type PreparedArtifact,
	PreparedArtifactSchema,
	preparedArtifactUrl,
} from '../formats/prepared-artifacts.ts';
import type { BuildInputs } from './inputs.ts';

export const PROFILE = 'web-1';
export const artifactJson = (value: PreparedArtifact | string) =>
	`${JSON.stringify(value, null, 2)}\n`;

export function preparedOutput(
	family: BuildInputs['families'][number],
	kind: PreparedArtifact['kind'],
	artifact: string,
	result: Omit<FontBuildResult, 'css'>,
) {
	const { id } = family;
	const css = renderCSSAssets(family.family, result.faces, result.entrypoints);
	const assets = [...result.fonts, ...css].sort((a, b) =>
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
		manifest: packageOutput(family, result),
		files: assets.map(({ filename, content }) => ({
			path: filename,
			size: Buffer.byteLength(content),
			sha256: sha256(content),
			url: `${url}/${filename}`,
		})),
	});
	return { assets, manifest };
}
