import type { PackageMetadata } from '@fontsource-utils/formats/package-metadata';
import type { PreparedArtifact } from '@fontsource-utils/formats/prepared-artifacts';

// The package summary omits source provenance and the original license URL.
export function packageOrigin(
	family: PreparedArtifact['metadata'],
	metadata: PackageMetadata,
) {
	return {
		source:
			family.project?.repository ??
			(family.provenance.type === 'github' ? family.provenance.repository : ''),
		version:
			family.sources.find((source) => source.sha256 === family.previewSource)
				?.fontVersion ?? '',
		license: {
			type: family.license.id,
			url: family.license.url,
			attribution: metadata.attribution ?? '',
		},
	};
}
export type PackageOrigin = ReturnType<typeof packageOrigin>;
