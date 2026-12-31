import { validateStrict } from 'compare-versions';
import { z } from 'zod';

import type { VariableAxes } from './catalog.ts';
import { packageKinds } from './package-kinds.ts';
import { PackageMetadataSchema } from './package-metadata.ts';
import {
	type PackageOutputManifest,
	PackageOutputSchema,
} from './package-output.ts';
import { familyPackages } from './package-versions.ts';
import { RegistryIdParamSchema } from './registry.ts';
import {
	hasPackageManifest,
	stableVersionPattern,
} from './release-versions.ts';
import { Sha256Schema } from './views.ts';

export { FamilyPackagesSchema } from './package-versions.ts';
export { hasPackageManifest } from './release-versions.ts';

// Include opt-in bundles. Styles can have different defaults (Pitagon Sans Mono);
// use the upright face for family-level controls when available.
export function packageAxes(
	{ faces }: PackageOutputManifest,
	registry?: Record<string, { precision: number }>,
): VariableAxes {
	const axes: VariableAxes = {};
	for (const face of faces) {
		for (const { tag, min, max, default: value } of face.axes ?? []) {
			if (!Object.hasOwn(axes, tag) || face.style === 'normal') {
				axes[tag] = {
					min: String(min),
					max: String(max),
					default: String(value),
					step: String(10 ** (registry?.[tag]?.precision ?? 0)),
				};
			}
		}
	}
	return axes;
}

// Publication advances independently of source registry snapshots.
export const PackageKindSchema = z.enum(packageKinds);

export const PackageVersionSchema = z
	.string()
	.refine(validateStrict, 'Expected an exact package version');

const PromotedPackagesSchema = familyPackages(
	PackageVersionSchema.regex(stableVersionPattern),
)
	.strict()
	.refine(
		(entry) => entry.static || entry.variable,
		'Expected a published package',
	);

export const PublishedPackageListSchema = z.record(
	RegistryIdParamSchema.shape.id,
	PromotedPackagesSchema,
);

// A filtered list may be empty, but a publication index must never be empty.
export const PublishedPackagesSchema = PublishedPackageListSchema.refine(
	(packages) => Object.keys(packages).length > 0,
	'Expected a nonempty publication index',
);
export type PublishedPackages = z.infer<typeof PublishedPackagesSchema>;

// The release ledger can retain an archived static sibling, but not a variable one.
export const PublicationIndexSchema = PublishedPackagesSchema.refine(
	(index) =>
		Object.values(index).every(
			({ variable }) => !variable || hasPackageManifest(variable),
		),
	'Variable packages require a v6 or newer manifest',
);

// Current catalog and Worker selections never include unmanifested packages.
export const CatalogPackagesSchema = PublicationIndexSchema.refine(
	(index) =>
		Object.values(index).every(
			({ static: version }) => !version || hasPackageManifest(version),
		),
	'Static packages require a v6 or newer manifest',
);

// An npm descriptor pins the complete view, including the ordered manifest digest.
export const PackageViewSchema = z.strictObject({
	artifact: Sha256Schema,
	metadata: PackageMetadataSchema,
	manifestHash: Sha256Schema,
});

export const PublishedPackageOutputSchema = z.object({
	id: RegistryIdParamSchema.shape.id,
	kind: PackageKindSchema,
	version: PackageVersionSchema,
	manifest: PackageOutputSchema,
	metadata: PackageMetadataSchema,
});

export type PublishedPackageOutput = z.infer<
	typeof PublishedPackageOutputSchema
>;
