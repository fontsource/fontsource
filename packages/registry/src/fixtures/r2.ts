import { hash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { http, server } from '@fontsource-utils/testing/http';
import { afterAll, expect, onTestFinished, vi } from 'vitest';

const registry = 'https://fontsource-registry.r2.test';
const artifacts = 'https://fontsource-artifacts.r2.test';

// Register before the first import of storage: its SDK client reads the environment once.
export function setupRegistryR2() {
	vi.stubEnv('REGISTRY_R2_ENDPOINT', 'https://r2.test');
	vi.stubEnv('REGISTRY_R2_ACCESS_KEY_ID', 'test');
	vi.stubEnv('REGISTRY_R2_SECRET_ACCESS_KEY', 'test');
	afterAll(() => vi.unstubAllEnvs());
	return { registry, artifacts };
}

export function mockArtifactBucket() {
	const objects = new Map<string, Response>();
	const uploaded: string[] = [];
	const heads: string[] = [];
	const key = (request: Request) => new URL(request.url).pathname.slice(1);
	server.use(
		http.head(`${artifacts}/*`, ({ request }) => {
			heads.push(key(request));
			const object = objects.get(key(request));
			return object
				? new Response(null, { headers: object.headers })
				: new Response(null, { status: 404 });
		}),
		http.get(`${artifacts}/*`, ({ request }) =>
			objects.get(key(request))?.clone(),
		),
		http.put(`${artifacts}/*`, async ({ request }) => {
			const path = key(request);
			expect(request.headers.get('if-none-match')).toBe('*');
			uploaded.push(path);
			if (objects.has(path)) {
				return new Response(null, { status: 412 });
			}
			objects.set(
				path,
				new Response(await request.bytes(), { headers: request.headers }),
			);
			return new Response(null);
		}),
	);
	return { objects, uploaded, heads };
}

export function serveLiveCatalog(revision: string, catalog: string) {
	const digest = hash('sha256', catalog);
	server.use(
		http.get(`${registry}/current.json`, () =>
			Response.json(
				{ schemaVersion: 1, registryRevision: revision },
				{ headers: { etag: '"live"', 'x-amz-meta-artifacts': digest } },
			),
		),
		http.get(
			`${registry}/snapshots/${revision}/artifacts.json`,
			() => new Response(catalog, { headers: { 'x-amz-meta-sha256': digest } }),
		),
	);
}

export function serveLocalArtifacts(root: string) {
	server.use(
		http.get(`${artifacts}/*`, async ({ request }) => {
			const key = new URL(request.url).pathname.slice(1);
			const body = await readFile(join(root, key));
			return new Response(body, {
				headers: { 'x-amz-meta-sha256': hash('sha256', body) },
			});
		}),
	);
}

export async function skipR2Retries() {
	// Exercise the final HTTP error, not the SDK's backoff schedule.
	const { S3Client } = await import('@aws-sdk/client-s3');
	const { client } = await import('../r2.ts');
	const singleAttempt = new S3Client({ maxAttempts: 1 });
	const retry = vi
		.spyOn(client.config, 'retryStrategy')
		.mockImplementation(singleAttempt.config.retryStrategy);
	onTestFinished(() => {
		retry.mockRestore();
		singleAttempt.destroy();
	});
}
