import { withFontContext } from '@fontsource-utils/core';
import { loadStaticFontFixture } from '@fontsource-utils/font-fixtures';
import { http, server } from '@fontsource-utils/testing/http';
import { beforeEach, expect, it } from 'vitest';

import { setupRegistryR2 } from './fixtures/r2.ts';
import { sha256 } from './shared.ts';

const { registry: bucket } = setupRegistryR2();
const {
	putArtifact,
	putCurrentObject,
	putObject,
	putSourcePreview,
	readCurrentSnapshot,
	readPreparedCatalog,
	uploads,
} = await import('./r2.ts');

const missing = () => new Response(null, { status: 404 });

beforeEach(() => {
	uploads.attempts = 0;
	uploads.objects = 0;
	uploads.bytes = 0;
});

it('backfills a full-source WOFF2 preview and reuses stored bytes', async () => {
	const original = loadStaticFontFixture();
	const source = { sha256: sha256(original), size: original.byteLength };
	const url = `${bucket}/sources/sha256/${source.sha256}`;
	const preview = `${url}/preview-1.woff2`;
	let stored: Request | undefined;
	server.use(
		http.head(preview, missing, { once: true }),
		http.get(url, () => new Response(new Uint8Array(original))),
		http.put(preview, ({ request }) => {
			stored = request;
			return new Response(null);
		}),
	);

	await withFontContext(async (ctx) => {
		await putSourcePreview(ctx, source);
		if (!stored) {
			throw new Error('Missing preview');
		}
		const bytes = await stored.bytes();
		expect(Buffer.from(bytes.subarray(0, 4)).toString()).toBe('wOF2');
		expect(stored.headers.get('if-none-match')).toBe('*');
		expect(stored.headers.get('content-type')).toBe('font/woff2');
		expect(stored.headers.get('x-amz-meta-sha256')).toBe(sha256(bytes));

		server.resetHandlers();
		const headers = stored.headers;
		server.use(http.head(preview, () => new Response(null, { headers })));
		await putSourcePreview(ctx, source);

		// Another writer can create the preview between HEAD and PUT.
		server.use(
			http.get(url, () => new Response(new Uint8Array(original))),
			http.put(preview, () => new Response(null, { status: 412 })),
			http.head(preview, missing, { once: true }),
		);
		await putSourcePreview(ctx, source);

		const conflict = new Headers(headers);
		conflict.set('x-amz-meta-sha256', '0'.repeat(64));
		server.use(
			http.head(preview, missing, { once: true }),
			http.head(preview, () => new Response(null, { headers: conflict })),
		);
		await expect(putSourcePreview(ctx, source)).rejects.toThrow(
			'Unable to archive preview',
		);

		server.use(
			http.head(preview, missing),
			http.get(url, () => new Response('corrupt')),
		);
		await expect(putSourcePreview(ctx, source)).rejects.toThrow(
			'Unable to archive preview',
		);
	});
});

it('rejects invalid originals and shared webfonts before upload', async () => {
	const body = Buffer.from('wOF2 invalid');
	const hash = sha256(body);
	const key = `sources/sha256/${hash}`;
	server.use(http.head(`${bucket}/${key}`, missing));
	await expect(
		putObject({
			kind: 'font',
			key,
			sha256: hash,
			size: body.length,
			contentType: 'font/otf',
			read: async () => body,
		}),
	).rejects.toThrow('ots-sanitize failed');
	await expect(
		putArtifact(`blobs/sha256/${hash}`, body, hash, {
			path: 'files/test.woff2',
		}),
	).rejects.toThrow('ots-sanitize failed');
	expect(uploads.attempts).toBe(0);
});

it('only uploads verified sources and repairs a missing content type', async () => {
	const body = loadStaticFontFixture();
	const object = {
		kind: 'font' as const,
		contentType: 'font/ttf' as const,
		key: 'sources/font',
		size: body.byteLength,
		sha256: sha256(body),
	};
	const url = `${bucket}/${object.key}`;
	server.use(http.head(url, missing));
	await expect(putObject(object)).rejects.toThrow(
		'Missing required R2 object sources/font',
	);
	await expect(
		putObject({ ...object, read: async () => new Uint8Array([0]) }),
	).rejects.toThrow('Object body does not match sources/font');

	const source = { ...object, read: async () => body };
	const headers = {
		'content-length': String(body.byteLength),
		'x-amz-meta-sha256': object.sha256,
	};
	server.use(
		http.put(url, async ({ request }) => {
			expect(request.headers.get('content-type')).toBe('font/ttf');
			expect(request.headers.get('x-amz-meta-sha256')).toBe(object.sha256);
			expect(await request.bytes()).toEqual(body);
			return new Response(null);
		}),
	);
	await putObject(source);
	server.use(http.head(url, () => new Response(null, { headers })));
	await putObject(source);
	expect(uploads).toEqual({
		objects: 2,
		bytes: body.byteLength * 2,
		attempts: 2,
	});

	server.resetHandlers();
	server.use(
		http.head(
			url,
			() =>
				new Response(null, {
					headers: { ...headers, 'content-type': 'font/ttf' },
				}),
		),
	);
	await putObject(object);
});

it('accepts a matching concurrent snapshot write without overwriting it', async () => {
	const body = new TextEncoder().encode('font');
	const key = 'snapshots/example/file';
	const url = `${bucket}/${key}`;
	const hash = sha256(body);
	server.use(
		http.put(url, ({ request }) => {
			expect(request.headers.get('if-none-match')).toBe('*');
			return new Response(null, { status: 412 });
		}),
		http.head(
			url,
			() =>
				new Response(null, {
					headers: { 'content-length': '4', 'x-amz-meta-sha256': hash },
				}),
		),
	);
	await putObject({
		kind: 'metadata',
		key,
		size: body.byteLength,
		sha256: hash,
		read: async () => body,
	});
	expect(uploads.objects).toBe(0);
});

const revision = 'a'.repeat(40);
const pointers = { abel: 'b'.repeat(64) };
const index = JSON.stringify(pointers);
const hash = sha256(index);

it('switches the registry and artifact index only if the planned baseline is still live', async () => {
	const url = `${bucket}/current.json`;
	const body = JSON.stringify({ schemaVersion: 1, registryRevision: revision });
	const etag = '"base-etag"';
	server.use(
		http.get(url, () => new Response(body, { headers: { etag } })),
		http.put(url, async ({ request }) => {
			expect(request.headers.get('if-match')).toBe(etag);
			expect(request.headers.get('content-type')).toBe('application/json');
			expect(request.headers.get('x-amz-meta-artifacts')).toBe(hash);
			expect(request.headers.get('x-amz-meta-views')).toBe('indexed');
			expect(await request.text()).toBe(body);
			return new Response(null, { status: 412 });
		}),
	);
	expect(await readCurrentSnapshot()).toEqual({
		revision,
		etag,
		artifacts: undefined,
	});
	await expect(putCurrentObject(Buffer.from(body), hash, etag)).rejects.toThrow(
		'Unable to upload current.json',
	);
	server.use(
		http.get(
			url,
			() =>
				new Response(body, { headers: { etag, 'x-amz-meta-artifacts': hash } }),
		),
	);
	expect(await readCurrentSnapshot()).toEqual({
		revision,
		etag,
		artifacts: hash,
	});
});

it('rejects missing or corrupt artifact indexes', async () => {
	const url = `${bucket}/snapshots/${revision}/artifacts.json`;
	const headers = { 'x-amz-meta-sha256': hash };
	for (const data of [null, '{}']) {
		server.use(http.get(url, () => new Response(data, { headers })));
		await expect(readPreparedCatalog(revision)).rejects.toThrow(
			'Missing or corrupt',
		);
	}
	server.use(http.get(url, () => new Response(index, { headers })));
	expect(await readPreparedCatalog(revision)).toEqual({ pointers, hash });
});
