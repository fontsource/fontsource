import { artifactFile } from '@fontsource-utils/artifacts';
import { sha256 } from '@fontsource-utils/formats/content';
import {
	type PreparedArtifact,
	PreparedArtifactSchema,
	packageViewKey,
	preparedArtifactPrefix,
} from '@fontsource-utils/formats/prepared-artifacts';
import { Sha256Schema } from '@fontsource-utils/formats/views';

import { artifactJson, type preparedOutput } from '../build/prepared-output.ts';
import { forEachConcurrent } from '../concurrency.ts';
import {
	ARTIFACTS,
	headObject,
	ImmutableConflict,
	objectMatches,
	putArtifact,
	readArtifact,
	readArtifactBytes,
	readBaseline,
	readCurrentSnapshot,
} from '../r2.ts';

export { ImmutableConflict };
export async function baseline(revision: string) {
	return readBaseline(revision, await readCurrentSnapshot());
}

export async function reuse(
	artifact: string,
	id: string,
	kind: PreparedArtifact['kind'],
	compilation: string,
) {
	const prefix = preparedArtifactPrefix(id, kind, artifact);
	const key = `${prefix}/manifest.json`;
	// A newly added kind and legacy manifests have no reusable compilation.
	const marker = await headObject(key, ARTIFACTS);
	if (marker?.Metadata?.compilation !== compilation) {
		return;
	}
	if (!marker.Metadata.sha256) {
		throw new ImmutableConflict(`Corrupt ${key}`);
	}
	const parsed = PreparedArtifactSchema.safeParse(
		await readArtifact(key, marker.Metadata.sha256),
	);
	// Historical metadata can predate today's schema. Recompile rather
	// than interpreting a manifest we can no longer validate.
	if (!parsed.success) {
		return;
	}
	const prior = parsed.data;
	if (prior.id !== id || prior.kind !== kind || prior.artifact !== artifact) {
		throw new ImmutableConflict(`Wrong manifest at ${key}`);
	}
	return prior;
}

export async function complete(prefix: string) {
	const manifest = await headObject(`${prefix}/manifest.json`, ARTIFACTS);
	return Boolean(
		manifest?.ContentLength &&
			Sha256Schema.safeParse(manifest.Metadata?.sha256).success,
	);
}

export const fileStats = {
	generated: 0,
	reused: 0,
	unique: 0,
	skipped: 0,
	savedBytes: 0,
};

export async function readPreparedFile(
	file: PreparedArtifact['files'][number],
) {
	const { key, sha256, size } = artifactFile(file);
	const bytes = await readArtifactBytes(key, sha256);
	if (bytes.length !== size) {
		throw new ImmutableConflict(`Incorrect size: ${key}`);
	}
	return bytes;
}

export async function upload(
	{ assets, manifest, view }: ReturnType<typeof preparedOutput>,
	compilation: string,
) {
	const prefix = preparedArtifactPrefix(
		manifest.id,
		manifest.kind,
		manifest.artifact,
	);
	const fresh = new Map(
		assets.map(({ filename, content }) => [
			filename,
			typeof content === 'string' ? Buffer.from(content) : content,
		]),
	);
	// CSS aliases and repeated faces can resolve to the same immutable file.
	const unique = new Map(manifest.files.map((file) => [file.sha256, file]));
	fileStats.generated += assets.length;
	fileStats.reused += manifest.files.length - assets.length;
	fileStats.unique += unique.size;
	fileStats.skipped += manifest.files.length;
	for (const file of manifest.files) {
		fileStats.savedBytes += file.size;
	}
	await forEachConcurrent(
		[...unique.values()],
		async (file) => {
			const bytes = fresh.get(file.path);
			if (!bytes) {
				// Reused binaries are already in their final location. Verify
				// their bytes before completing the new immutable manifest.
				await readPreparedFile(file);
				return;
			}
			const ref = artifactFile(file);
			if (await objectMatches(ref, ARTIFACTS)) {
				return;
			}
			fileStats.skipped--;
			fileStats.savedBytes -= ref.size;
			await putArtifact(
				ref.key,
				bytes,
				file.path.endsWith('.css') ? 'text/css; charset=utf-8' : 'font/woff2',
				file.sha256,
			);
		},
		8,
	);
	await putArtifact(
		packageViewKey(view.hash),
		Buffer.from(view.body),
		'application/json',
		view.hash,
	);
	const body = Buffer.from(artifactJson(manifest));
	await putArtifact(
		`${prefix}/manifest.json`,
		body,
		'application/json',
		sha256(body),
		compilation,
	);
}
