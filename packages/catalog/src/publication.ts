import { packageKinds } from '@fontsource-utils/formats/package';
import {
	CatalogPackagesSchema,
	PublicationIndexSchema,
	type PublishedPackages,
} from '@fontsource-utils/formats/publication';
import { hasPackageManifest } from '@fontsource-utils/formats/versions';
import {
	readPinnedPackage,
	readPublishedPackage,
} from '@fontsource-utils/registry/published';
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
	pairing = false,
) {
	const primaryKind = packageKinds.find((kind) => versions[kind]);
	async function load(kind: keyof typeof versions, version: string) {
		const result = await readPublishedPackage(id, kind, version, {
			allowPinnedFallback: mode === 'stage',
		});
		if (result.origin) {
			logger.warn('Recovered published output from the npm pin', {
				operation: 'registry.search',
				fontId: id,
				kind,
				version,
			});
		}
		const include =
			pairing &&
			(kind === 'static' || !!result.output.manifest.entrypoints['wght.css']);
		const primary = kind === primaryKind;
		const verified =
			mode === 'stage' && !result.origin && (primary || include)
				? await readPinnedPackage(result.output)
				: result;
		return {
			output: verified.output,
			origin: verified.origin,
			artifact: include && verified.origin ? verified.prepared : undefined,
		};
	}

	// Static is the primary package when both scopes are present.
	const packages = await Promise.all(
		packageKinds.flatMap((kind) => {
			const version = versions[kind];
			return version ? [load(kind, version)] : [];
		}),
	);
	const primary = packages[0];

	return {
		outputs: packages.map((pkg) => pkg.output),
		// Search previews never need private storage.
		origin: primary.origin,
		artifacts: packages.flatMap((pkg) => (pkg.artifact ? [pkg.artifact] : [])),
	};
}
