import type { BuildInputs } from '../build/inputs.ts';
import { sha256 } from '../content.ts';
import { preparedArtifactPrefix } from '../formats/prepared-artifacts.ts';

export class ArtifactConflict extends Error {}

export async function createUploader() {
	const { S3Client, HeadObjectCommand, PutObjectCommand, S3ServiceException } =
		await import('@aws-sdk/client-s3');
	const required = (name: string) => {
		const value = process.env[name];
		if (!value) {
			throw new Error(`Missing environment variable ${name}`);
		}
		return value;
	};
	const client = new S3Client({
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
				Metadata: { sha256: checksum },
				CacheControl: 'public, max-age=31536000, immutable',
			}),
		);
	};
	return {
		upload,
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
