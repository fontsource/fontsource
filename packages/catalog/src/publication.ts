import { ApiError } from '@fontsource-utils/api';
import {
	CatalogPackagesSchema,
	hasPackageManifest,
	PublicationIndexSchema,
	type PublishedPackages,
} from '@fontsource-utils/formats/published-packages';
import {
	readPinnedPackage,
	readPublishedOutput,
} from '@fontsource-utils/registry/published';
import { isTransientRegistryError } from '@fontsource-utils/registry-client';
import { logger } from '@fontsource-utils/telemetry/logger';

// The release ledger can retain an archived static sibling. Never select it.
export function catalogPackages(input: unknown) {
	const ledger = PublicationIndexSchema.parse(input);
	for (const [id, versions] of Object.entries(ledger)) {
		if (versions.static && !hasPackageManifest(versions.static)) {
			if (versions.variable) {
				delete versions.static;
			} else {
				delete ledger[id];
			}
		}
	}
	return CatalogPackagesSchema.parse(ledger);
}

export type CatalogMode = 'preview' | 'stage';

export async function readPackages(
	id: string,
	versions: PublishedPackages[string],
	mode: CatalogMode,
) {
	async function load(kind: keyof typeof versions, version: string) {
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
				mode === 'preview' ||
				unverified ||
				!isTransientRegistryError(error)
			) {
				throw error;
			}
			const recovered = await readPinnedPackage({ id, kind, version });
			logger.warn('Recovered published output from the npm pin', {
				operation: 'registry.search',
				fontId: id,
				kind,
				version,
			});
			return recovered;
		}
	}

	// Static is the primary package when both scopes are present.
	const packages = await Promise.all(
		(['static', 'variable'] as const).flatMap((kind) => {
			const version = versions[kind];
			return version ? [load(kind, version)] : [];
		}),
	);
	const primary = packages[0];

	return {
		outputs: packages.map((pkg) => pkg.output),
		// Search previews never need private storage.
		origin:
			mode === 'stage'
				? (primary.origin ?? (await readPinnedPackage(primary.output)).origin)
				: undefined,
	};
}
