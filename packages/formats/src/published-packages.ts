import { validateStrict } from 'compare-versions';
import { z } from 'zod';

import type { VariableAxes } from './catalog.ts';
import { PackageMetadataSchema } from './package-metadata.ts';
import {
	type PackageOutputManifest,
	PackageOutputSchema,
} from './package-output.ts';
import { RegistryIdParamSchema } from './registry.ts';
import { Sha256Schema } from './views.ts';

// Apply only to resolved versions, never to ranges or npm tags.
export const hasPackageManifest = (version: string) =>
	Number.parseInt(version, 10) >= 6;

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
export const PackageVersionSchema = z
	.string()
	.refine(validateStrict, 'Expected an exact package version');
export const PackageKindSchema = z.enum(['static', 'variable']);
const PromotedVersionSchema = PackageVersionSchema.regex(/^\d+\.\d+\.\d+$/);
export const PublishedPackagesSchema = z
	.record(
		RegistryIdParamSchema.shape.id,
		z
			.strictObject({
				static: PromotedVersionSchema.optional(),
				variable: PromotedVersionSchema.optional(),
			})
			.refine(
				(entry) => entry.static || entry.variable,
				'Expected a published package',
			),
	)
	.refine(
		(packages) => Object.keys(packages).length > 0,
		'Expected a nonempty publication index',
	);
export type PublishedPackages = z.infer<typeof PublishedPackagesSchema>;

// Public readers still accept archived v5 indexes. Current release and search
// inputs must have a sealed manifest for every variable package.
export const PublicationIndexSchema = PublishedPackagesSchema.refine(
	(index) =>
		Object.values(index).every(
			({ variable }) => !variable || hasPackageManifest(variable),
		),
	'Variable packages require a v6 or newer manifest',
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
