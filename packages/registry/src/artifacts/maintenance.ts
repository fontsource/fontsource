import {
	DeleteObjectsCommand,
	PutObjectCommand,
	paginateListObjectsV2,
} from '@aws-sdk/client-s3';
import { blobKey } from '@fontsource-utils/artifacts';
import { compareStrings, sha256 } from '@fontsource-utils/formats/content';
import {
	PreparedArtifactSchema,
	preparedArtifactPrefix,
} from '@fontsource-utils/formats/prepared-artifacts';
import { IdSchema } from '@fontsource-utils/formats/views';

import { forEachConcurrent } from '../concurrency.ts';
import {
	ARTIFACTS,
	client,
	headObject,
	objectMatches,
	putArtifact,
	readArtifact,
	readArtifactBytes,
} from '../r2.ts';

// The SDK retries requests, but not sockets reset while consuming a GET body.
// Re-read once from the start; never retry a failed checksum or a delete here.
async function read<T>(get: () => Promise<T>) {
	try {
		return await get();
	} catch (error) {
		if (
			error instanceof Error &&
			'code' in error &&
			error.code === 'ECONNRESET'
		) {
			return get();
		}
		throw error;
	}
}

interface BlobSource {
	sha256: string;
	size: number;
	sources: string[];
}

export async function* families() {
	for await (const page of paginateListObjectsV2(
		{ client },
		{ Bucket: ARTIFACTS, Prefix: 'prepared/', Delimiter: '/' },
	)) {
		for (const folder of page.CommonPrefixes ?? []) {
			yield IdSchema.parse(folder.Prefix?.split('/')[1]);
		}
	}
}

// One family bounds memory even for a full-bucket audit. All historical
// completion markers are roots, not just the current publication pointers.
async function inventory(id: string) {
	const root = `prepared/${IdSchema.parse(id)}/`;
	const stored = new Map<string, number>();
	const markers: string[] = [];
	for await (const page of paginateListObjectsV2(
		{ client },
		{ Bucket: ARTIFACTS, Prefix: root },
	)) {
		for (const { Key, Size } of page.Contents ?? []) {
			if (!Key?.startsWith(root) || Size === undefined) {
				throw new Error('Invalid inventory entry');
			}
			if (Key.endsWith('/manifest.json')) {
				markers.push(Key);
			} else {
				stored.set(Key, Size);
			}
		}
	}
	const blobs = new Map<string, BlobSource>();
	await forEachConcurrent(markers, async (key) => {
		const manifest = PreparedArtifactSchema.parse(
			await read(() => readArtifact(key)),
		);
		const prefix = preparedArtifactPrefix(
			manifest.id,
			manifest.kind,
			manifest.artifact,
		);
		if (key !== `${prefix}/manifest.json`) {
			throw new Error(`Wrong manifest at ${key}`);
		}
		for (const file of manifest.files) {
			const item = blobs.get(file.sha256) ?? {
				sha256: file.sha256,
				size: file.size,
				sources: [],
			};
			if (item.size !== file.size) {
				throw new Error(`Conflicting size in ${key}`);
			}
			const source = `${prefix}/${file.path}`;
			if (stored.has(source)) {
				if (stored.get(source) !== file.size) {
					throw new Error(`Incorrect size: ${source}`);
				}
				item.sources.push(source);
			}
			blobs.set(file.sha256, item);
		}
	});
	const files = [...blobs.values()].sort((a, b) =>
		compareStrings(a.sha256, b.sha256),
	);
	for (const file of files) {
		file.sources.sort();
	}
	return { files, manifests: markers.length };
}

async function verified(key: string, file: BlobSource) {
	const bytes = await read(() => readArtifactBytes(key, file.sha256));
	if (bytes.length !== file.size) {
		throw new Error(`Incorrect size: ${key}`);
	}
	return bytes;
}

export async function verify(id: string) {
	const { files, manifests } = await inventory(id);
	await forEachConcurrent(files, async (file) => {
		await verified(blobKey(file.sha256), file);
	});
	return { id, manifests, verified: files.length };
}

export async function migrate(id: string, approval?: string) {
	const { files, manifests } = await inventory(id);
	const present = new Set<string>();
	await forEachConcurrent(files, async (file) => {
		if (
			await objectMatches(
				{ key: blobKey(file.sha256), size: file.size, sha256: file.sha256 },
				ARTIFACTS,
			)
		) {
			present.add(file.sha256);
		} else if (!file.sources.length) {
			throw new Error(`No source for ${file.sha256}`);
		}
	});
	const missing = files.filter((file) => !present.has(file.sha256));
	const newBytes = missing.reduce((total, file) => total + file.size, 0);
	const legacyBytes = files.reduce(
		(total, file) => total + file.sources.length * file.size,
		0,
	);
	const plan = {
		action: 'migrate',
		id,
		manifests,
		uniqueBlobs: files.length,
		expectedPuts: missing.length,
		newBytes,
		legacyBytes,
		reclaimableBytes: legacyBytes - newBytes,
		missing: missing.map((file) => ({
			source: file.sources[0],
			target: blobKey(file.sha256),
			size: file.size,
		})),
	};
	const digest = sha256(JSON.stringify(plan));
	if (approval !== undefined) {
		if (approval !== digest) {
			throw new Error('Migration plan changed or approval invalid');
		}
		await forEachConcurrent(missing, async (file) => {
			const source = file.sources[0];
			const bytes = await verified(source, file);
			const target = blobKey(file.sha256);
			await putArtifact(
				target,
				bytes,
				source.endsWith('.css') ? 'text/css; charset=utf-8' : 'font/woff2',
				file.sha256,
			);
			await verified(target, file);
		});
	}
	return { ...plan, digest };
}

// One server-dated receipt for the whole deployment, not a layout field on
// each manifest. Only the maintenance command ever reads it.
const receipt = 'maintenance/prepared-blobs-v1';
// Renew even after a rollback to the same code: stale approvals must not
// carry across deployments. This is an operator receipt, not a font artifact.
export async function recordCutover() {
	const body = crypto.randomUUID();
	await client.send(
		new PutObjectCommand({
			Bucket: ARTIFACTS,
			Key: receipt,
			Body: body,
			Metadata: { sha256: sha256(body) },
		}),
	);
}

export async function prune(id: string, approval?: string) {
	const { files, manifests } = await inventory(id);
	const candidates = files.filter((file) => file.sources.length);
	const cutover = await headObject(receipt, ARTIFACTS);
	const recorded = cutover?.LastModified?.getTime();
	if (!recorded || !cutover?.Metadata?.sha256) {
		throw new Error('Require verified cutover');
	}
	const plan = {
		cutover: cutover.Metadata.sha256,
		recorded,
		action: 'prune',
		id,
		manifests,
		uniqueBlobs: files.length,
		candidates,
		reclaimableBytes: candidates.reduce(
			(sum, file) => sum + file.size * file.sources.length,
			0,
		),
	};
	await read(() => readArtifactBytes(receipt, plan.cutover));
	const digest = sha256(JSON.stringify(plan));
	if (approval !== undefined && approval !== digest) {
		throw new Error('Cleanup plan changed or approval invalid');
	}
	// Audit all retained files, including releases with no legacy copies.
	await forEachConcurrent(
		files,
		async (file) => {
			await verified(blobKey(file.sha256), file);
		},
		24,
	);
	if (approval !== undefined) {
		// A digest can have hundreds of copies. Bound reads across the family
		// and finish checking every copy before the first delete.
		const copies = candidates.flatMap((file) =>
			file.sources.map((key) => ({ key, file })),
		);
		await forEachConcurrent(
			copies,
			async ({ key, file }) => {
				await verified(key, file);
			},
			32,
		);
		// R2 accepts up to 1,000 keys per DeleteObjects request. Check the
		// receipt between batches as well as after the slow verification pass.
		const keys = copies.map(({ key }) => key);
		for (let start = 0; start < keys.length; start += 1000) {
			const current = await headObject(receipt, ARTIFACTS);
			if (
				current?.Metadata?.sha256 !== plan.cutover ||
				current.LastModified?.getTime() !== recorded
			) {
				throw new Error('Cutover changed during verification or cleanup');
			}
			await read(() => readArtifactBytes(receipt, plan.cutover));
			const batch = keys.slice(start, start + 1000);
			const { Deleted, Errors } = await client.send(
				new DeleteObjectsCommand({
					Bucket: ARTIFACTS,
					Delete: { Objects: batch.map((Key) => ({ Key })) },
				}),
			);
			// A successful HTTP response can include per-key errors.
			const removed = new Set(Deleted?.map(({ Key }) => Key));
			if (
				Errors?.length ||
				Deleted?.length !== batch.length ||
				!batch.every((key) => removed.has(key))
			) {
				throw new Error(
					`Incomplete cleanup for ${id}; re-plan before retrying`,
				);
			}
		}
	}
	return { ...plan, digest };
}
