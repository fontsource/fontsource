import { viewIndexKey } from '@fontsource-utils/formats/view-index';
import { Sha256Schema } from '@fontsource-utils/formats/views';
import type { z } from 'zod';

import { badGateway, notFound } from '../../utils/errors.ts';
import { selectedSnapshot } from './snapshot.ts';

// Completed indexes are immutable. Keep only validated lookups, not whole
// shards, live revision pointers, or response bodies.
const indexedKeys = new Map<string, string>();
const maxIndexedKeys = 1024;

function isIndex(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function registryViewKey(
	bucket: R2Bucket,
	{ revision, indexed }: { revision: string; indexed: boolean },
	path: string,
) {
	if (indexed && path.includes('/')) {
		const lookup = `${revision}/${path}`;
		const cached = indexedKeys.get(lookup);
		if (cached) {
			return cached;
		}
		const index = await bucket.get(viewIndexKey(revision, path));
		if (!index) {
			throw badGateway('Bad Gateway. Registry view index is missing.');
		}
		const entries: unknown = await index.json().catch(() => null);
		if (!isIndex(entries)) {
			throw badGateway('Bad Gateway. Registry view index is invalid.');
		}
		if (!Object.hasOwn(entries, path)) {
			return;
		}
		const digest = Sha256Schema.safeParse(entries[path]);
		if (!digest.success) {
			throw badGateway('Bad Gateway. Registry view index is invalid.');
		}
		const key = `views/sha256/${digest.data}`;
		if (indexedKeys.size >= maxIndexedKeys) {
			const oldest = indexedKeys.keys().next();
			if (!oldest.done) {
				indexedKeys.delete(oldest.value);
			}
		}
		indexedKeys.set(lookup, key);
		return key;
	}
	// Completed snapshots from before view indexing contain direct objects.
	return `snapshots/${revision}/api/${path}`;
}

export async function loadRegistryView(
	bucket: R2Bucket,
	path: string,
	{
		revision,
		onlyIf,
		notFoundMessage,
		requireIndexedObject,
	}: {
		revision?: string;
		onlyIf?: Headers;
		notFoundMessage?: string;
		requireIndexedObject?: boolean;
	},
) {
	const snapshot = await selectedSnapshot(bucket, revision);
	const key = await registryViewKey(bucket, snapshot, path);
	const object =
		key && (await bucket.get(key, onlyIf ? { onlyIf } : undefined));
	if (!object) {
		if (notFoundMessage && !(requireIndexedObject && key && snapshot.indexed)) {
			throw notFound(notFoundMessage);
		}
		throw badGateway('Bad Gateway. Registry snapshot is incomplete.');
	}
	return { object, revision: snapshot.revision };
}

export const readRegistryView = async <T>(
	bucket: R2Bucket,
	path: string,
	schema: z.ZodType<T>,
	notFoundMessage?: string,
): Promise<T> => {
	const { object } = await loadRegistryView(bucket, path, { notFoundMessage });
	const parsed = schema.safeParse(
		'body' in object ? await object.json().catch(() => undefined) : undefined,
	);
	if (!parsed.success) {
		throw badGateway('Bad Gateway. Registry snapshot view is invalid.');
	}

	return parsed.data;
};
