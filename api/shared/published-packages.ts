import { validateStrict } from 'compare-versions';
import { z } from 'zod';

import { RegistryFamilyDetailSchema } from '../../registry/views.ts';
import { PackageOutputSchema } from './package-output.ts';
import { RegistryIdParamSchema } from './registry.ts';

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
			.object({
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
export const PublishedPackageOutputSchema = z.object({
	id: RegistryIdParamSchema.shape.id,
	kind: PackageKindSchema,
	version: PackageVersionSchema,
	manifest: PackageOutputSchema,
	metadata: RegistryFamilyDetailSchema,
});
