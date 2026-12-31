import { ApiError } from '@fontsource-utils/api';
import type { PublishedPackages } from '@fontsource-utils/formats/published-packages';
import { isTransientRegistryError } from '@fontsource-utils/registry-client';

import { readPublishedOutput } from './published/output.ts';
import { readPinnedPackage } from './published/pinned.ts';

export type { PackageOrigin } from './published/origin.ts';
export { readPinnedPackage, readPublishedOutput };

// Reading the npm pin requires private storage. Only staging opts into fallback.
export async function readPublishedPackage(
	id: string,
	kind: keyof PublishedPackages[string],
	version: string,
	{ allowPinnedFallback }: { allowPinnedFallback: boolean },
) {
	try {
		return {
			output: await readPublishedOutput(id, kind, version),
			origin: undefined,
		};
	} catch (error) {
		// Older Workers return the same 502 for corrupt data and outages.
		const unverified =
			error instanceof ApiError &&
			error.status === 502 &&
			error.response.headers.get('X-Fontsource-Package-Error') !==
				'unavailable';
		if (
			!allowPinnedFallback ||
			unverified ||
			!isTransientRegistryError(error)
		) {
			throw error;
		}
		return readPinnedPackage({ id, kind, version });
	}
}
