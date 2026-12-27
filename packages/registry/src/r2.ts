import type { HeadObjectCommandOutput } from '@aws-sdk/client-s3';
import {
	GetObjectCommand,
	HeadObjectCommand,
	PutObjectCommand,
	S3Client,
	S3ServiceException,
} from '@aws-sdk/client-s3';
import { convertFont, type FontContext } from '@fontsource-utils/core';
import { archiveManifestSchema } from '@fontsource-utils/formats/family';
import { parseJson } from '@fontsource-utils/formats/json';
import {
	CurrentSnapshotSchema,
	PreparedCatalogSchema,
} from '@fontsource-utils/formats/registry';
import {
	REGISTRY_PREVIEW_VERSION,
	Sha256Schema,
} from '@fontsource-utils/formats/views';

import { checkFont } from './font-check.ts';
import { sha256 } from './shared.ts';

const BUCKET = 'fontsource-registry';
export const ARTIFACTS = 'fontsource-artifacts';
export class ImmutableConflict extends Error {}

const requireEnv = (name: string): string => {
	const value = process.env[name];
	if (!value) {
		throw new Error(`Missing environment variable ${name}`);
	}
	return value;
};

export const client = new S3Client({
	endpoint: requireEnv('REGISTRY_R2_ENDPOINT'),
	credentials: {
		accessKeyId: requireEnv('REGISTRY_R2_ACCESS_KEY_ID'),
		secretAccessKey: requireEnv('REGISTRY_R2_SECRET_ACCESS_KEY'),
	},
	region: 'auto',
	// Archive requests are idempotent, so tolerate transient R2 connectivity
	// failures beyond the SDK's default three attempts.
	maxAttempts: 10,
	// R2 does not support the SDK's default full-object CRC32 uploads; the
	// archive verifies each object against its registry SHA-256 instead.
	requestChecksumCalculation: 'WHEN_REQUIRED',
});

export const readManifest = async (revision: string) => {
	const key = `snapshots/${revision}/manifest.json`;
	const { Body } = await client.send(
		new GetObjectCommand({ Bucket: BUCKET, Key: key }),
	);
	if (!Body) {
		throw new Error(`Missing ${key}`);
	}
	const manifest = archiveManifestSchema.parse(
		parseJson(await Body.transformToString()),
	);
	if (manifest.registryRevision !== revision) {
		throw new Error(`Wrong revision in ${key}`);
	}
	return manifest;
};

export const headObject = async (
	key: string,
	bucket = BUCKET,
): Promise<HeadObjectCommandOutput | undefined> => {
	try {
		return await client.send(
			new HeadObjectCommand({ Bucket: bucket, Key: key }),
		);
	} catch (error) {
		if (
			error instanceof S3ServiceException &&
			error.$metadata.httpStatusCode === 404
		) {
			return undefined;
		}
		throw new Error(`Unable to inspect ${key}`, { cause: error });
	}
};

export async function readCurrentSnapshot() {
	const { Body, ETag, Metadata } = await client.send(
		new GetObjectCommand({ Bucket: BUCKET, Key: 'current.json' }),
	);
	if (!Body || !ETag) {
		throw new Error('Missing current snapshot');
	}
	const { registryRevision } = CurrentSnapshotSchema.parse(
		parseJson(await Body.transformToString()),
	);
	return {
		revision: registryRevision,
		etag: ETag,
		artifacts: Metadata?.artifacts,
	};
}

export async function readArtifactBytes(Key: string, expected?: string) {
	const { Body, Metadata } = await client
		.send(new GetObjectCommand({ Bucket: ARTIFACTS, Key }))
		.catch((cause) => {
			throw new Error(`Unable to read ${Key}`, { cause });
		});
	const bytes = await Body?.transformToByteArray();
	if (
		!bytes ||
		!Metadata?.sha256 ||
		sha256(bytes) !== Metadata.sha256 ||
		(expected && expected !== Metadata.sha256)
	) {
		throw new ImmutableConflict(`Corrupt ${Key}`);
	}
	return bytes;
}

export async function readArtifact(
	key: string,
	expected?: string,
): Promise<unknown> {
	const bytes = await readArtifactBytes(key, expected);
	return parseJson(Buffer.from(bytes).toString());
}

export async function readPreparedCatalog(revision: string) {
	const key = `snapshots/${revision}/artifacts.json`;
	const { Body, Metadata } = await client.send(
		new GetObjectCommand({ Bucket: BUCKET, Key: key }),
	);
	const bytes = await Body?.transformToString();
	if (!bytes || !Metadata?.sha256 || sha256(bytes) !== Metadata.sha256) {
		throw new Error(`Missing or corrupt ${key}`);
	}
	const pointers = PreparedCatalogSchema.parse(parseJson(bytes));
	return { pointers, hash: Metadata.sha256 };
}

export async function readBaseline(
	base: string,
	live: Awaited<ReturnType<typeof readCurrentSnapshot>>,
) {
	if (live.revision !== base) {
		throw new Error('The live registry changed; replan the catalog update');
	}
	if (!live.artifacts) {
		return;
	}
	const prior = await readPreparedCatalog(base);
	if (prior.hash !== live.artifacts) {
		throw new Error('Wrong live artifact index');
	}
	return prior.pointers;
}

export const objectMatches = async (
	{
		key,
		size,
		sha256,
		contentType,
	}: Pick<ImmutableObject, 'key' | 'size' | 'sha256' | 'contentType'>,
	bucket = BUCKET,
) => {
	const object = await headObject(key, bucket);
	if (!object) {
		return false;
	}
	if (object.ContentLength !== size || object.Metadata?.sha256 !== sha256) {
		throw new ImmutableConflict(`Existing R2 object does not match ${key}`);
	}
	return (
		bucket === ARTIFACTS || !contentType || object.ContentType === contentType
	);
};

type ObjectContent =
	| {
			kind: 'font';
			path?: string;
			contentType: 'font/ttf' | 'font/otf' | 'font/woff2';
	  }
	| {
			kind: 'metadata';
			contentType?: 'application/json' | 'text/css; charset=utf-8';
	  };

type ImmutableObject = ObjectContent & {
	key: string;
	size: number;
	sha256: string;
	metadata?: Record<string, string>;
	read?: () => Promise<Uint8Array>;
};

export const putObject = async (object: ImmutableObject): Promise<void> => {
	// Snapshot keys are new on the common path. Create them atomically instead
	// of paying for a HEAD on every view. Shared sources are usually reusable.
	const snapshot = object.key.startsWith('snapshots/');
	if (!snapshot && (await objectMatches(object))) {
		return;
	}
	if (!object.read) {
		throw new Error(`Missing required R2 object ${object.key}`);
	}

	const body = await object.read();
	if (body.byteLength !== object.size || sha256(body) !== object.sha256) {
		throw new Error(`Object body does not match ${object.key}`);
	}

	await writeImmutable(BUCKET, object, body, snapshot);
};

function artifactContent(path: string): ObjectContent {
	if (path.endsWith('.woff2')) {
		return { kind: 'font', path, contentType: 'font/woff2' };
	}
	if (path.endsWith('.css')) {
		return { kind: 'metadata', contentType: 'text/css; charset=utf-8' };
	}
	if (path.endsWith('.json')) {
		return { kind: 'metadata', contentType: 'application/json' };
	}
	throw new Error(`Unsupported artifact: ${path}`);
}

// Create only. On collision, writeImmutable verifies the existing bytes' size and checksum.
export async function putArtifact(
	key: string,
	body: Uint8Array,
	checksum: string,
	{ path = key, compilation }: { path?: string; compilation?: string } = {},
) {
	const object = {
		key,
		size: body.byteLength,
		sha256: checksum,
		...artifactContent(path),
		metadata: compilation ? { compilation } : undefined,
	};
	await writeImmutable(ARTIFACTS, object, body, true);
}

// Each archive or build command owns one R2 client for the life of its process.
export const uploads = { objects: 0, bytes: 0, attempts: 0 };

async function writeImmutable(
	bucket: string,
	object: ImmutableObject,
	body: Uint8Array,
	createOnly: boolean,
) {
	if (object.kind === 'font') {
		await checkFont(body, object.path ?? object.key);
	}
	uploads.attempts++;
	try {
		await client.send(
			new PutObjectCommand({
				Bucket: bucket,
				Key: object.key,
				CacheControl:
					bucket === ARTIFACTS
						? 'public, max-age=31536000, immutable'
						: undefined,
				IfNoneMatch: createOnly ? '*' : undefined,
				Body: body,
				ContentType: object.contentType,
				Metadata: {
					sha256: object.sha256,
					...object.metadata,
				},
			}),
		);
		uploads.objects++;
		uploads.bytes += body.byteLength;
	} catch (error) {
		if (
			createOnly &&
			error instanceof S3ServiceException &&
			error.$metadata.httpStatusCode === 412 &&
			(await objectMatches(object, bucket))
		) {
			return;
		}
		throw new Error(`Unable to upload ${object.key}`, { cause: error });
	}
}

export const putSourcePreview = async (
	ctx: FontContext,
	source: Pick<ImmutableObject, 'sha256' | 'size'>,
): Promise<void> => {
	const sourceKey = `sources/sha256/${source.sha256}`;
	const key = `${sourceKey}/preview-${REGISTRY_PREVIEW_VERSION}.woff2`;
	// Keep each encoding version immutable, even after the encoder is upgraded.
	const existing = await headObject(key);
	if (existing) {
		if (
			existing.ContentType !== 'font/woff2' ||
			!existing.ContentLength ||
			!Sha256Schema.safeParse(existing.Metadata?.sha256).success
		) {
			throw new Error(`Invalid archived preview ${key}`);
		}
		return;
	}

	try {
		// Read the verified archive, including sources without a GitHub upstream.
		const original = await client.send(
			new GetObjectCommand({ Bucket: BUCKET, Key: sourceKey }),
		);
		const bytes = await original.Body?.transformToByteArray();
		if (
			!bytes ||
			bytes.byteLength !== source.size ||
			sha256(bytes) !== source.sha256
		) {
			throw new Error(`Object body does not match ${sourceKey}`);
		}
		const [preview] = await convertFont(ctx, bytes, ['woff2'], source.sha256);
		const object: ImmutableObject = {
			kind: 'font',
			key,
			size: preview.data.byteLength,
			sha256: sha256(preview.data),
			contentType: 'font/woff2',
		};
		await writeImmutable(BUCKET, object, preview.data, true);
	} catch (error) {
		throw new Error(`Unable to archive preview ${key}`, { cause: error });
	}
};

export const putCurrentObject = async (
	body: Uint8Array,
	artifacts: string,
	etag: string,
): Promise<void> => {
	try {
		await client.send(
			new PutObjectCommand({
				Bucket: BUCKET,
				Key: 'current.json',
				IfMatch: etag,
				Body: body,
				Metadata: { artifacts, views: 'indexed' },
				ContentType: 'application/json',
			}),
		);
	} catch (error) {
		throw new Error('Unable to upload current.json', { cause: error });
	}
};
