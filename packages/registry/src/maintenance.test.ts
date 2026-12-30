import { http, server } from '@fontsource-utils/testing/http';
import { expect, it } from 'vitest';

import { newMathArtifact } from './fixtures/publication.ts';
import { mockArtifactBucket, setupRegistryR2 } from './fixtures/r2.ts';
import { sha256 } from './shared.ts';

const { artifacts } = setupRegistryR2();
const { migrate, verify } = await import('./artifacts/maintenance.ts');

function fixture() {
	const { objects, uploaded } = mockArtifactBucket();
	const { manifest, bytes } = newMathArtifact();
	const prefix = `prepared/new-math/static/${manifest.artifact}`;
	const key = `${prefix}/manifest.json`;
	const body = JSON.stringify(manifest);
	const blob = `blobs/sha256/${sha256(bytes)}`;
	const headers = {
		'last-modified': new Date().toUTCString(),
		etag: '"v1"',
		'x-amz-meta-sha256': sha256(body),
		'x-amz-meta-compilation': 'prior',
	};
	objects.set(key, new Response(body, { headers }));
	for (const file of manifest.files) {
		objects.set(
			`${prefix}/${file.path}`,
			new Response(bytes, {
				headers: {
					'x-amz-meta-sha256': file.sha256,
					'content-length': String(file.size),
				},
			}),
		);
	}
	server.use(
		http.get(`${artifacts}/`, ({ request }) => {
			const url = new URL(request.url);
			expect(url.searchParams.get('prefix')).toBe('prepared/new-math/');
			const entries = [...objects.keys()].filter((k) =>
				k.startsWith('prepared/'),
			);
			const listed = url.searchParams.has('continuation-token') ? entries : [];
			return new Response(
				`<ListBucketResult>${listed.length ? '' : '<NextContinuationToken>next</NextContinuationToken>'}${listed.map((k) => `<Contents><Key>${k}</Key><Size>${objects.get(k)?.headers.get('content-length') ?? 0}</Size></Contents>`).join('')}</ListBucketResult>`,
			);
		}),
	);
	return { objects, uploaded, key, blob, body, bytes, prefix };
}

it('copies each missing blob once across pages without rewriting any manifest', async () => {
	const { objects, uploaded, key, blob, body, bytes, prefix } = fixture();
	objects.delete(`${prefix}/index.css`);
	const plan = await migrate('new-math');
	expect(plan).toMatchObject({
		expectedPuts: 1,
		reclaimableBytes: bytes.length,
	});
	await expect(migrate('new-math', 'invalid')).rejects.toThrow('approval');
	expect(uploaded).toEqual([]);
	await migrate('new-math', plan.digest);
	expect(uploaded).toEqual([blob]);
	expect(await objects.get(key)?.clone().text()).toBe(body);
	expect((await migrate('new-math')).expectedPuts).toBe(0);
	expect(await verify('new-math')).toMatchObject({ verified: 1 });
	objects.set(
		blob,
		new Response(new Uint8Array(bytes.length), {
			headers: { 'x-amz-meta-sha256': sha256(bytes) },
		}),
	);
	await expect(verify('new-math')).rejects.toThrow('Corrupt');
});

it('blocks migration if neither the declared source nor its blob exists', async () => {
	const { objects, key } = fixture();
	for (const path of objects.keys()) {
		if (path !== key) {
			objects.delete(path);
		}
	}
	await expect(migrate('new-math')).rejects.toThrow('No source');
});
