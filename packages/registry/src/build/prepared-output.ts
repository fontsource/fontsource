import type { FontBuildResult } from '@fontsource-utils/core';
import { renderCSSAssets } from '@fontsource-utils/core/css';
import { type FamilyPlan, planOutput } from '@fontsource-utils/distribution';
import {
	compareStrings,
	packageView,
	sha256,
} from '@fontsource-utils/formats/content';
import { describePackage } from '@fontsource-utils/formats/package-metadata';
import { packageOutput } from '@fontsource-utils/formats/package-output';
import {
	type PreparedArtifact,
	PreparedArtifactSchema,
	preparedArtifactUrl,
} from '@fontsource-utils/formats/prepared-artifacts';
import type { RegistryFamilyDetail } from '@fontsource-utils/formats/views';

export const PROFILE = 'web-1';
export const artifactJson = (value: PreparedArtifact) =>
	`${JSON.stringify(value, null, 2)}\n`;

// The artifact identity already includes axis defaults. Older CLIs
// reject extra distribution fields in the v1 manifest.
export function preparedMetadata(family: RegistryFamilyDetail) {
	const { axisDefaults: _defaults, ...distribution } = family.distribution;
	return { ...family, distribution };
}

export function preparedOutput(
	family: RegistryFamilyDetail,
	plan: FamilyPlan,
	artifact: string,
	result:
		| (Pick<FontBuildResult, 'fonts' | 'faces'> &
				Pick<PreparedArtifact, 'outlinePreviews'>)
		| PreparedArtifact,
) {
	const { id } = family;
	const reused = 'manifest' in result;
	const { kind } = plan.output;
	const output = planOutput(
		plan,
		reused ? result.manifest.faces : result.faces,
	);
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
