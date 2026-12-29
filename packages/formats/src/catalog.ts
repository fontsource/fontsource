import { z } from 'zod';

import { FamilyPackagesSchema } from './package-versions.ts';
import type { PublishedPackages } from './published-packages.ts';

export const FONT_STYLES = ['normal', 'italic'] as const;
export const catalogStyle = (style: string): (typeof FONT_STYLES)[number] =>
	style === 'normal' ? 'normal' : 'italic';
export const FONT_CATEGORIES = [
	'sans-serif',
	'serif',
	'display',
	'handwriting',
	'monospace',
	'icons',
	'other',
] as const;
export const FONT_TYPES = ['google', 'league', 'icons', 'other'] as const;

const axis = z.object({
	default: z.string(),
	min: z.string(),
	max: z.string(),
	step: z.string(),
});
export type VariableAxes = Record<string, z.infer<typeof axis>>;

const PublishedFamilySchema = z
	.object({
		id: z.string().min(1),
		family: z.string().min(1),
		subsets: z.array(z.string().min(1)).min(1),
		weights: z.array(z.number()).min(1),
		styles: z.array(z.enum(FONT_STYLES)).min(1),
		defSubset: z.string().min(1),
		lastModified: z.iso.date(),
		category: z.enum(FONT_CATEGORIES),
		type: z.enum(FONT_TYPES),
		license: z.object({
			type: z.string(),
			url: z.string(),
			attribution: z.string(),
		}),
		source: z.string(),
		version: z.string(),
		npmVersion: z.string(),
		packages: FamilyPackagesSchema,
		variable: z.union([z.literal(false), z.record(z.string(), axis)]),
		variableFamily: z.string().min(1).optional(),
		unicodeRange: z.record(z.string(), z.string()),
	})
	.refine(
		(family) =>
			family.npmVersion ===
				(family.packages.static ?? family.packages.variable) &&
			Boolean(family.variable) === Boolean(family.packages.variable) &&
			family.subsets.includes(family.defSubset) &&
			family.subsets.every((subset) =>
				Object.hasOwn(family.unicodeRange, subset),
			),
		'Inconsistent package selection or subset metadata',
	);
export const FontCatalogSchema = z
	.record(z.string(), PublishedFamilySchema)
	.refine(
		(catalog) =>
			Object.keys(catalog).length > 0 &&
			Object.entries(catalog).every(([id, family]) => family.id === id),
		'Empty or inconsistent published catalog',
	);
export type PublishedFamily = z.infer<typeof PublishedFamilySchema>;

// Check both sides of the selection. A matching primary version alone can
// conceal a stale variable sibling or a removed family.
export function matchesCatalogSelection(
	catalog: z.infer<typeof FontCatalogSchema>,
	packages: PublishedPackages,
) {
	const ids = Object.keys(catalog);
	return (
		ids.length === Object.keys(packages).length &&
		ids.every((id) => {
			const selected = packages[id];
			const pinned = catalog[id].packages;
			return (
				selected &&
				selected.static === pinned.static &&
				selected.variable === pinned.variable
			);
		})
	);
}

// The previous Worker still reads frozen metadata until this catalog is promoted.
type UnicodeRangeMap = Record<string, string>;
export type SourceFontMetadata = Omit<
	PublishedFamily,
	'packages' | 'npmVersion'
> & { npmVersion?: string };

export type FontCatalog = Record<string, SourceFontMetadata>;

/** The v5 catalog stores numeric slice ranges as `[0]`, but publishes `0` files. */
export const legacyRanges = (ranges: UnicodeRangeMap) =>
	Object.fromEntries(
		Object.entries(ranges).map(([key, range]) => [
			key.replace(/^\[|\]$/g, ''),
			range,
		]),
	);

/**
 * Returns the union of explicit subset names and unicode-range keys.
 *
 * The legacy metadata API exposed both views, so downstream consumers expect
 * subset-driven URLs to work for either representation.
 */
export const getMetadataSubsetKeys = (
	metadata: SourceFontMetadata,
): string[] => {
	const unicodeKeys = Object.keys(legacyRanges(metadata.unicodeRange));

	return unicodeKeys.length > 0
		? Array.from(new Set([...unicodeKeys, ...metadata.subsets]))
		: metadata.subsets;
};

export function buildVariableIndex(
	catalog: Record<
		string,
		Pick<SourceFontMetadata, 'family' | 'variable' | 'variableFamily'>
	>,
) {
	const index: Record<string, { family: string; axes: VariableAxes }> = {};
	for (const [id, { family, variable, variableFamily }] of Object.entries(
		catalog,
	)) {
		if (variable) {
			index[id] = { family: variableFamily ?? family, axes: variable };
		}
	}
	return index;
}
