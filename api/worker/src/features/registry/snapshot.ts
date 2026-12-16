import { CurrentSnapshotSchema } from '@fontsource-utils/registry/snapshot';

import { badGateway, notFound } from '../../utils/errors.ts';

export const getCurrentSnapshot = async (bucket: R2Bucket) => {
	const object = await bucket.get('current.json');
	if (!object) {
		throw badGateway('Bad Gateway. Registry snapshot is unavailable.');
	}

	const current = CurrentSnapshotSchema.safeParse(
		await object.json().catch(() => null),
	);
	if (!current.success) {
		throw badGateway('Bad Gateway. Registry snapshot pointer is invalid.');
	}

	return {
		revision: current.data.registryRevision,
		artifacts: object.customMetadata?.artifacts,
		indexed: object.customMetadata?.views === 'indexed',
	};
};

export async function selectedSnapshot(bucket: R2Bucket, revision?: string) {
	if (!revision) {
		return getCurrentSnapshot(bucket);
	}
	// Only a completed manifest makes a pinned snapshot readable.
	const manifest = await bucket.head(`snapshots/${revision}/manifest.json`);
	if (!manifest) {
		throw notFound('Not Found. Registry snapshot does not exist.');
	}
	return { revision, indexed: manifest.customMetadata?.views === 'indexed' };
}
