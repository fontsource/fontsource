import { http, server } from '@fontsource-utils/testing/http';
import { expect, it } from 'vitest';

import { newMathArtifact } from './fixtures/publication.ts';
import { mockArtifactBucket, setupRegistryR2 } from './fixtures/r2.ts';
import { sha256 } from './shared.ts';

const { artifacts } = setupRegistryR2();
const { migrate, verify, prune, recordCutover, families } = await import(
	'./artifacts/maintenance.ts'
);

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
		http.put(
			`${artifacts}/maintenance/prepared-blobs-v1`,
			async ({ request }) => {
				const headers = new Headers(request.headers);
				headers.set('last-modified', new Date().toUTCString());
				objects.set(
					'maintenance/prepared-blobs-v1',
					new Response(await request.bytes(), { headers }),
				);
				return new Response(null);
			},
		),
		http.get(`${artifacts}/`, ({ request }) => {
			const url = new URL(request.url);
			if (url.searchParams.get('prefix') === 'prepared/') {
				return new Response(
					'<ListBucketResult><CommonPrefixes><Prefix>prepared/new-math/</Prefix></CommonPrefixes></ListBucketResult>',
				);
			}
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
	const listed: string[] = [];
	for await (const id of families()) {
		listed.push(id);
	}
	expect(listed).toEqual(['new-math']);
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

it('prunes only reviewed duplicates after grace and verifies both copies before deleting', async () => {
	const { objects, key, blob, bytes, prefix } = fixture();
	await migrate('new-math', (await migrate('new-math')).digest);
	const orphan = `${prefix}/unrelated.css`;
	objects.set(orphan, new Response('keep'));
	const initial = await prune('new-math');
	expect(initial.reclaimableBytes).toBe(bytes.length * 3);
	await expect(prune('new-math', initial.digest)).rejects.toThrow('7 days');
	const receipt = 'maintenance/prepared-blobs-v1';
	await recordCutover();
	const before = await prune('new-math');
	await recordCutover();
	await expect(prune('new-math', before.digest)).rejects.toThrow('approval');
	const headers = objects.get(receipt)?.headers;
	expect.assert(headers);
	const weekAgo = Date.now() - 7 * 86400000;
	headers.set('last-modified', new Date(weekAgo + 60_000).toUTCString());
	const renewed = await prune('new-math');
	await expect(prune('new-math', renewed.digest)).rejects.toThrow('7 days');
	headers.set('last-modified', new Date(weekAgo).toUTCString());
	const plan = await prune('new-math');
	for (const path of [blob, `${prefix}/index.css`]) {
		const valid = objects.get(path);
		expect.assert(valid);
		objects.set(
			path,
			new Response(new Uint8Array(bytes.length), { headers: valid.headers }),
		);
		await expect(prune('new-math', plan.digest)).rejects.toThrow('Corrupt');
		objects.set(path, valid);
	}
	const original = objects.get(receipt);
	expect.assert(original);
	server.use(
		http.get(
			`${artifacts}/${blob}`,
			() => {
				objects.delete(receipt);
				return objects.get(blob)?.clone();
			},
			{ once: true },
		),
	);
	await expect(prune('new-math', plan.digest)).rejects.toThrow(
		'Cutover changed',
	);
	expect(objects.has(`${prefix}/index.css`)).toBe(true);
	objects.set(receipt, original);
	const denied = `${prefix}/index.css`;
	let allowAll = false;
	server.use(
		http.post(`${artifacts}/`, async ({ request }) => {
			const xml = await request.text();
			const results = Array.from(
				xml.matchAll(/<Key>([^<]+)<\/Key>/g),
				([, key]) => {
					if (key === denied && !allowAll) {
						return `<Error><Key>${key}</Key><Code>AccessDenied</Code></Error>`;
					}
					objects.delete(key);
					return `<Deleted><Key>${key}</Key></Deleted>`;
				},
			);
			return new Response(`<DeleteResult>${results.join('')}</DeleteResult>`);
		}),
	);
	await expect(prune('new-math', plan.digest)).rejects.toThrow(
		'Incomplete cleanup',
	);
	await expect(prune('new-math', plan.digest)).rejects.toThrow('approval');
	const retry = await prune('new-math');
	expect(retry.candidates).toMatchObject([{ sources: [denied] }]);
	allowAll = true;
	await prune('new-math', retry.digest);
	expect([...objects.keys()].sort()).toEqual(
		[key, blob, orphan, receipt].sort(),
	);
	expect((await prune('new-math')).candidates).toEqual([]);
});
