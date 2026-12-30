import { paginateListObjectsV2 } from '@aws-sdk/client-s3';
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
	objectMatches,
	putArtifact,
	readArtifact,
	readArtifactBytes,
} from '../r2.ts';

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
		const manifest = PreparedArtifactSchema.parse(await readArtifact(key));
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
	const bytes = await readArtifactBytes(key, file.sha256);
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
