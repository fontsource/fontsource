import type { BuildInputs } from '../build/inputs.ts';
import { sha256 } from '../content.ts';
import {
	type PreparedArtifact,
	PreparedArtifactSchema,
	preparedArtifactPrefix,
} from '../formats/prepared-artifacts.ts';

export class ArtifactConflict extends Error {}

export async function createUploader(base?: string) {
	const {
		GetObjectCommand,
		S3Client,
		HeadObjectCommand,
		PutObjectCommand,
		S3ServiceException,
	} = await import('@aws-sdk/client-s3');
	const required = (name: string) => {
		const value = process.env[name];
		if (!value) {
			throw new Error(`Missing environment variable ${name}`);
		}
		return value;
	};
	// Standalone maintenance can still supply artifact-only credentials.
	const archive =
		base || !process.env.R2_S3_ENDPOINT ? await import('../r2.ts') : undefined;
	const previous =
		base && archive
			? await archive.readBaseline(base, await archive.readCurrentSnapshot())
			: undefined;
	const client =
		archive?.client ??
		new S3Client({
			endpoint: required('R2_S3_ENDPOINT'),
			region: 'auto',
			credentials: {
				accessKeyId: required('R2_ACCESS_KEY_ID'),
				secretAccessKey: required('R2_SECRET_ACCESS_KEY'),
			},
			requestChecksumCalculation: 'WHEN_REQUIRED',
		});
	const head = async (key: string) => {
		try {
			return await client.send(
				new HeadObjectCommand({ Bucket: 'fontsource-artifacts', Key: key }),
			);
		} catch (error) {
			if (
				!(
					error instanceof S3ServiceException &&
					error.$metadata.httpStatusCode === 404
				)
			) {
				throw error;
			}
			return undefined;
		}
	};
	const upload = async (
		key: string,
		body: Uint8Array,
		contentType: string,
		checksum = sha256(body),
		compilation?: string,
	) => {
		const target = { Bucket: 'fontsource-artifacts', Key: key };
		const existing = await head(key);
		if (existing) {
			if (
				existing.ContentLength !== body.byteLength ||
				existing.Metadata?.sha256 !== checksum
			) {
				throw new ArtifactConflict(`Existing artifact does not match ${key}`);
			}
			return;
		}
		await client.send(
			new PutObjectCommand({
				...target,
				Body: body,
				ContentType: contentType,
				Metadata: { sha256: checksum, ...(compilation ? { compilation } : {}) },
				CacheControl: 'public, max-age=31536000, immutable',
			}),
		);
	};
	return {
		upload,
		async reuse(
			id: string,
			kind: PreparedArtifact['kind'],
			compilation: string,
		) {
			const artifact = previous?.[id];
			if (!artifact) {
				return;
			}
			const prefix = preparedArtifactPrefix(id, kind, artifact);
			const key = `${prefix}/manifest.json`;
			// A newly added kind and legacy manifests have no reusable compilation.
			const marker = await head(key);
			if (marker?.Metadata?.compilation !== compilation) {
				return;
			}
			const get = async (Key: string) => {
				const { Body } = await client.send(
					new GetObjectCommand({ Bucket: 'fontsource-artifacts', Key }),
				);
				if (!Body) {
					throw new Error(`Missing ${Key}`);
				}
				return Body.transformToByteArray();
			};
			const bytes = await get(key);
			if (sha256(bytes) !== marker.Metadata.sha256) {
				throw new ArtifactConflict(`Corrupt ${key}`);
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
			if (
				prior.id !== id ||
				prior.kind !== kind ||
				prior.artifact !== artifact
			) {
				throw new ArtifactConflict(`Wrong manifest at ${key}`);
			}
			return { prior, read: (path: string) => get(`${prefix}/${path}`) };
		},
		async complete(family: BuildInputs['families'][number], artifact: string) {
			// A manifest is written last, only after every immutable object is verified.
			for (const kind of ['static', 'variable'] as const) {
				if (!family.distribution[kind]) {
					continue;
				}
				const manifest = await head(
					`${preparedArtifactPrefix(family.id, kind, artifact)}/manifest.json`,
				);
				if (
					!manifest?.ContentLength ||
					!/^[0-9a-f]{64}$/.test(manifest.Metadata?.sha256 ?? '')
				) {
					return false;
				}
			}
			return true;
		},
	};
}
