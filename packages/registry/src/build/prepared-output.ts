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
import { withLegacyImports } from './v5-imports.ts';

export const PROFILE = 'web-1';
export const artifactJson = (value: PreparedArtifact) =>
	`${JSON.stringify(value, null, 2)}\n`;

export function preparedOutput(
	family: BuildInputs['families'][number],
	kind: PreparedArtifact['kind'],
	artifact: string,
	result: Omit<FontBuildResult, 'css'> | PreparedArtifact,
) {
	const { id } = family;
	const reused = 'manifest' in result;
	const { faces, entrypoints } = reused ? result.manifest : result;
	const output = {
		faces,
		entrypoints: withLegacyImports(id, kind, entrypoints),
	};
	const css = renderCSSAssets(family.family, output.faces, output.entrypoints);
	const assets = reused ? css : [...result.fonts, ...css];
	const url = preparedArtifactUrl(id, kind, artifact);
	const manifest = PreparedArtifactSchema.parse({
		schemaVersion: 1,
		id,
		kind,
		artifact,
		profile: PROFILE,
		metadata: family,
		manifest: packageOutput(family, output),
		files: [
			...(reused
				? result.files
						.filter((file) => file.path.endsWith('.woff2'))
						.map((file) => ({ ...file, url: `${url}/${file.path}` }))
				: []),
			...assets.map(({ filename, content }) => ({
				path: filename,
				size: Buffer.byteLength(content),
				sha256: sha256(content),
				url: `${url}/${filename}`,
			})),
		].sort((a, b) => compareStrings(a.path, b.path)),
	});
	return { assets, manifest };
}
