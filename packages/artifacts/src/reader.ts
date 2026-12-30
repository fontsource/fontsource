import {
	type PreparedArtifact,
	PreparedArtifactSchema,
	preparedArtifactPrefix,
	preparedArtifactUrl,
} from '@fontsource-utils/formats/prepared-artifacts';

export interface ArtifactFile {
	key: string;
	sha256: string;
	size: number;
}

export function artifactFile(
	prefix: string,
	file: PreparedArtifact['files'][number],
): ArtifactFile {
	return {
		key: `${prefix}/${file.path}`,
		sha256: file.sha256,
		size: file.size,
	};
}

// Older package releases need not have today's family metadata. The exact
// descriptor pins this artifact and its output manifest, not the live catalog.
export function publishedFiles(
	{
		id,
		kind,
		artifact,
		manifest,
	}: Pick<PreparedArtifact, 'id' | 'kind' | 'artifact' | 'manifest'>,
	inventory: unknown,
) {
	const files = PreparedArtifactSchema.shape.files.parse(inventory);
	const base = preparedArtifactUrl(id, kind, artifact);
	const prefix = preparedArtifactPrefix(id, kind, artifact);
	const result = new Map<string, ArtifactFile>();
	for (const file of files) {
		if (file.url !== `${base}/${file.path}` || result.has(file.path)) {
			throw new Error('Invalid published file inventory');
		}
		result.set(file.path, artifactFile(prefix, file));
	}
	for (const face of manifest.faces) {
		for (const source of face.sources) {
			if (!result.has(`files/${source.filename}`)) {
				throw new Error('Incomplete published file inventory');
			}
		}
	}
	return result;
}

export function matchesFile(
	file: ArtifactFile,
	object: { size: number; customMetadata?: Record<string, string> },
) {
	return (
		object.size === file.size && object.customMetadata?.sha256 === file.sha256
	);
}

export const blobKey = (sha256: string) => `blobs/sha256/${sha256}`;
