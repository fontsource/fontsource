import { viewIndexKey } from '@fontsource-utils/registry/snapshot';
import { Sha256Schema } from '@fontsource-utils/registry/views';
import type { z } from 'zod';

import { badGateway, notFound } from '../../utils/errors.ts';
import { selectedSnapshot } from './snapshot.ts';

async function registryViewKey(
	bucket: R2Bucket,
	{ revision, indexed }: { revision: string; indexed: boolean },
	path: string,
) {
	if (indexed && path.includes('/')) {
		const index = await bucket.get(viewIndexKey(revision, path));
		if (!index) {
			throw badGateway('Bad Gateway. Registry view index is missing.');
		}
		const entries = await index
			.json<Record<string, unknown>>()
			.catch(() => null);
		if (!entries || typeof entries !== 'object' || Array.isArray(entries)) {
			throw badGateway('Bad Gateway. Registry view index is invalid.');
		}
		if (!Object.hasOwn(entries, path)) {
			return;
		}
		const digest = Sha256Schema.safeParse(entries[path]);
		if (!digest.success) {
			throw badGateway('Bad Gateway. Registry view index is invalid.');
		}
		return `views/sha256/${digest.data}`;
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
	}: { revision?: string; onlyIf?: Headers; notFoundMessage?: string },
) {
	const snapshot = await selectedSnapshot(bucket, revision);
	const key = await registryViewKey(bucket, snapshot, path);
	const object =
		key && (await bucket.get(key, onlyIf ? { onlyIf } : undefined));
	if (!object) {
		if (notFoundMessage) {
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
		'body' in object ? await object.json() : undefined,
	);
	if (!parsed.success) {
		throw badGateway('Bad Gateway. Registry snapshot view is invalid.');
	}

	return parsed.data;
};
