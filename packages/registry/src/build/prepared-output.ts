import type { FontBuildResult } from '@fontsource-utils/core';
import { renderCSSAssets } from '@fontsource-utils/core/css';
import { compareStrings, sha256 } from '@fontsource-utils/formats/content';
import {
	describePackage,
	type PackageMetadata,
} from '@fontsource-utils/formats/package-metadata';
import {
	type PackageOutputManifest,
	packageOutput,
} from '@fontsource-utils/formats/package-output';
import {
	type PreparedArtifact,
	PreparedArtifactSchema,
	preparedArtifactUrl,
} from '@fontsource-utils/formats/prepared-artifacts';

import type { BuildInputs } from './inputs.ts';
import { withLegacyImports } from './v5-imports.ts';

export const PROFILE = 'web-1';
export const artifactJson = (value: PreparedArtifact) =>
	`${JSON.stringify(value, null, 2)}\n`;

// The descriptor pins this small view. Its digest also binds the exact ordered
// faces and CSS mappings without copying the full prepared artifact into npm.
export function packageView(
	metadata: PackageMetadata,
	manifest: PackageOutputManifest,
	artifact?: string,
) {
	const body = JSON.stringify({
		artifact,
		metadata,
		manifestHash: sha256(JSON.stringify(manifest)),
	});
	return { body, hash: sha256(body) };
}

// The artifact identity already includes the optical size. Older CLIs
// reject extra distribution fields in the v1 manifest.
export function preparedMetadata(family: BuildInputs['families'][number]) {
	const { defaultOpticalSize: _pin, ...distribution } = family.distribution;
	return { ...family, distribution };
}

export function preparedOutput(
	family: BuildInputs['families'][number],
	kind: PreparedArtifact['kind'],
	artifact: string,
	result:
		| (Omit<FontBuildResult, 'css'> & Pick<PreparedArtifact, 'outlinePreviews'>)
		| PreparedArtifact,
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
		metadata: preparedMetadata(family),
		outlinePreviews: result.outlinePreviews,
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
	const view = packageView(
		describePackage(family, manifest.manifest),
		manifest.manifest,
		artifact,
	);
	return { assets, manifest, view };
}
