import { z } from 'zod';

import { FONT_CATEGORIES } from './catalog.ts';
import {
	matchesPackageScope,
	type PackageOutputManifest,
} from './package-output.ts';
import { IdSchema, type RegistryFamilyDetail } from './views.ts';

// This is a package summary, never a copy of the live registry record.
export const PackageMetadataSchema = z.strictObject({
	schemaVersion: z.literal(1),
	id: IdSchema,
	family: z.string().min(1),
	provider: IdSchema,
	attribution: z.string().min(1).optional(),
	category: z.enum(FONT_CATEGORIES),
	variable: z.boolean(),
	weights: z.array(z.union([z.number(), z.string()])),
	styles: z.array(z.string()),
	subsets: z.array(z.string()),
	defaultSubset: z.string(),
});

export type PackageMetadata = z.infer<typeof PackageMetadataSchema>;

function summarizeFaces({ faces }: Pick<PackageOutputManifest, 'faces'>) {
	return {
		variable: faces[0].isVariable,
		weights: [...new Set(faces.map((face) => face.weight))].sort(
			(a, b) => Number.parseFloat(String(a)) - Number.parseFloat(String(b)),
		),
		styles: [...new Set(faces.map((face) => face.style))].sort(),
		subsets: [...new Set(faces.map((face) => face.subset))].sort(),
	};
}

export type PackageFamily = Pick<
	RegistryFamilyDetail,
	| 'id'
	| 'family'
	| 'provider'
	| 'sourceModified'
	| 'classifications'
	| 'symbols'
	| 'distribution'
	| 'license'
>;

export const packageCategory = (
	family: PackageFamily,
): PackageMetadata['category'] =>
	family.classifications
		.map((value) => (value === 'slab-serif' ? 'serif' : value))
		.find((value) => value !== 'symbols') ??
	(family.symbols?.inputModes.includes('name-ligature') ? 'icons' : 'other');

// Some upstream copyright fields are placeholders. Leave the complete license
// as the source of truth rather than guessing a credit from a designer name.
export function licenseAttribution(value?: string) {
	const credit = value?.trim();
	return credit && !/^(?:none|\?+\.?)$/i.test(credit) ? credit : undefined;
}

export function describePackage(
	family: PackageFamily,
	manifest: PackageOutputManifest,
): PackageMetadata {
	const { characters } = family.distribution;
	const summary = summarizeFaces(manifest);
	const preferred =
		characters.type === 'subsets' ? characters.defaultSubset : undefined;
	return {
		schemaVersion: 1,
		id: family.id,
		family: family.family,
		provider: family.provider,
		attribution: licenseAttribution(family.license.attribution),
		category: packageCategory(family),
		...summary,
		defaultSubset:
			preferred && summary.subsets.includes(preferred)
				? preferred
				: manifest.faces[0].subset,
	};
}

export function matchesOutput(
	metadata: PackageMetadata,
	manifest: PackageOutputManifest,
	variable: boolean,
) {
	const expected = summarizeFaces(manifest);
	return (
		manifest.family === metadata.family &&
		metadata.variable === variable &&
		matchesPackageScope(manifest, metadata.id, variable) &&
		expected.subsets.includes(metadata.defaultSubset) &&
		(['weights', 'styles', 'subsets'] as const).every(
			(key) =>
				expected[key].length === metadata[key].length &&
				expected[key].every((value, i) => value === metadata[key][i]),
		)
	);
}
