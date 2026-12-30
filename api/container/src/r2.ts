import { AwsClient } from 'aws4fetch';

import { UploadError } from '../../shared/build.ts';

const requireEnv = (key: string): string => {
	const value = process.env[key];
	if (!value) {
		throw new Error(`Missing container environment variable "${key}".`);
	}
	return value;
};

const client = (() => {
	const endpoint = requireEnv('R2_S3_ENDPOINT').replace(/\/+$/, '');
	const bucket = requireEnv('FONTS_BUCKET_NAME');

	return {
		bucket,
		endpoint,
		client: new AwsClient({
			accessKeyId: requireEnv('R2_ACCESS_KEY_ID'),
			secretAccessKey: requireEnv('R2_SECRET_ACCESS_KEY'),
			service: 's3',
			region: 'auto',
		}),
	};
})();

const buildObjectUrl = (key: string): string =>
	`${client.endpoint}/${client.bucket}/${key.split('/').map(encodeURIComponent).join('/')}`;

// ZIP warming is best effort. If the probe fails, still try the upload.
export async function isStored(key: string, size: number) {
	// Sign directly to avoid the upload client's retry backoff on an optional probe.
	const request = await client.client.sign(buildObjectUrl(key), {
		method: 'HEAD',
	});
	const response = await fetch(request, {
		signal: AbortSignal.timeout(2000),
	}).catch(() => undefined);
	return (
		response?.ok && response.headers.get('Content-Length') === String(size)
	);
}

interface PutObjectMetadata {
	cacheControl?: string;
	contentType?: string;
}

/**
 * Writes one object directly to the configured R2 bucket from the container.
 */
export const putObject = async (
	key: string,
	body: Uint8Array,
	metadata: PutObjectMetadata = {},
): Promise<void> => {
	const headers: Record<string, string> = {
		'Content-Length': String(body.byteLength),
	};

	if (metadata.cacheControl) {
		headers['Cache-Control'] = metadata.cacheControl;
	}

	if (metadata.contentType) {
		headers['Content-Type'] = metadata.contentType;
	}

	const response = await client.client.fetch(buildObjectUrl(key), {
		method: 'PUT',
		body: body.slice(),
		headers,
	});

	if (!response.ok) {
		const text = await response.text();
		throw new UploadError(
			response.status,
			`Failed to upload ${key}: ${response.status} ${text || response.statusText}`,
		);
	}
};
