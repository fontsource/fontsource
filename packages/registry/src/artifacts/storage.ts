import { GetObjectCommand } from '@aws-sdk/client-s3';

import { artifactJson, type preparedOutput } from '../build/prepared-output.ts';
import { forEachConcurrent } from '../concurrency.ts';
import { sha256 } from '../content.ts';
import {
	type PreparedArtifact,
	PreparedArtifactSchema,
	packageViewKey,
	preparedArtifactPrefix,
} from '../formats/prepared-artifacts.ts';
import {
	ARTIFACTS,
	client,
	headObject,
	ImmutableConflict,
	putArtifact,
	readBaseline,
	readCurrentSnapshot,
} from '../r2.ts';

export { ImmutableConflict };
export async function baseline(revision: string) {
	return readBaseline(revision, await readCurrentSnapshot());
}

export async function reuse(
	artifact: string | undefined,
	id: string,
	kind: PreparedArtifact['kind'],
	compilation: string,
) {
	if (!artifact) {
		return;
	}
	const prefix = preparedArtifactPrefix(id, kind, artifact);
	const key = `${prefix}/manifest.json`;
	// A newly added kind and legacy manifests have no reusable compilation.
	const marker = await headObject(key, ARTIFACTS);
	if (marker?.Metadata?.compilation !== compilation) {
		return;
	}
	const get = async (Key: string) => {
		const { Body } = await client.send(
			new GetObjectCommand({ Bucket: ARTIFACTS, Key }),
		);
		if (!Body) {
			throw new Error(`Missing ${Key}`);
		}
		return Body.transformToByteArray();
	};
	const bytes = await get(key);
	if (sha256(bytes) !== marker.Metadata.sha256) {
		throw new ImmutableConflict(`Corrupt ${key}`);
	}
	const parsed = PreparedArtifactSchema.safeParse(
		JSON.parse(Buffer.from(bytes).toString()),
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
	return {
		prior,
		async read(file: PreparedArtifact['files'][number]) {
			const bytes = await get(`${prefix}/${file.path}`);
			if (bytes.byteLength !== file.size || sha256(bytes) !== file.sha256) {
				throw new ImmutableConflict(
					`${id}: artifact integrity mismatch for ${file.path}`,
				);
			}
			return bytes;
		},
	};
}

// Only staged builds can trust the completion marker. Repair checks each file.
export async function complete(prefix: string) {
	const manifest = await headObject(`${prefix}/manifest.json`, ARTIFACTS);
	return Boolean(
		manifest?.ContentLength &&
			/^[0-9a-f]{64}$/.test(manifest.Metadata?.sha256 ?? ''),
	);
}

export async function upload(
	{ assets, manifest, view }: ReturnType<typeof preparedOutput>,
	compilation: string,
	previous: Awaited<ReturnType<typeof reuse>>,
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
	await forEachConcurrent(
		manifest.files,
		async (file) => {
			const bytes = fresh.get(file.path) ?? (await previous?.read(file));
			if (!bytes) {
				throw new Error(`Missing ${file.path}`);
			}
			await putArtifact(
				`${prefix}/${file.path}`,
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
