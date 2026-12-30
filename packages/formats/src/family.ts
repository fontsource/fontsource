import { z } from 'zod';

import { RevisionSchema as revisionSchema } from './registry.ts';
import {
	AxisDefaultsSchema,
	ClassificationSchema as fontClassificationSchema,
	IdSchema as idSchema,
	LanguageIdSchema as languageIdSchema,
	OmitExtraSchema,
	ProjectDonationSchema,
	ProjectHomepageSchema,
	RegistryLanguageSchema,
	RfnReferenceSchema,
	SampleTextSchema as sampleTextSchema,
	ScriptSchema as scriptSchema,
	Sha256Schema as sha256Schema,
	TagIdSchema as tagIdSchema,
	UnicodeRangeSchema,
	UnicodeScalarSchema as unicodeScalarSchema,
} from './views.ts';

export const familyProviderSchema = z.enum([
	'google',
	'google-icons',
	'fontsource',
]);
const dateSchema = z.iso.date();
const finiteNumberSchema = z.number().finite();
const fontStyleSchema = z.enum(['normal', 'italic']);
const classificationsSchema = z
	.array(fontClassificationSchema)
	.min(1)
	.refine(
		(values) =>
			values.filter((value) =>
				['serif', 'sans-serif', 'slab-serif'].includes(value),
			).length <= 1,
		{ message: 'must not contain conflicting serif classifications' },
	);
const staticVariantSchema = z.strictObject({
	weight: z.number().int().min(1).max(1000),
	style: fontStyleSchema,
});
const sourcePathSchema = z
	.string()
	.min(1)
	.refine(
		(value) =>
			!value.startsWith('/') &&
			!value.includes('\\') &&
			!value.split('/').includes('..'),
		{ message: 'must be a safe repository-relative POSIX path' },
	);
const githubRepositorySchema = z
	.string()
	.regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/);

const previewContextSchema = z.strictObject({
	fallbackFamilies: z.array(z.string().min(1)).min(1),
});

export const languageCatalogSchema = z.record(
	languageIdSchema,
	RegistryLanguageSchema.omit({ id: true, direction: true }).extend({
		requiredCodepoints: z.array(unicodeScalarSchema).min(1).optional(),
	}),
);

export const upstreamsSchema = z.strictObject({
	googleFonts: z.strictObject({
		repository: z.literal('google/fonts'),
		revision: revisionSchema,
		heldMigrations: z.array(idSchema).min(1).optional(),
	}),
	googleIcons: z.strictObject({
		repository: z.literal('google/material-design-icons'),
		revision: revisionSchema,
	}),
	namFiles: z.strictObject({
		repository: z.literal('googlefonts/nam-files'),
		revision: revisionSchema,
	}),
	fontFiles: z.strictObject({
		repository: z.literal('fontsource/font-files'),
		revision: revisionSchema,
	}),
});

export const deprecationRegistrySchema = z.record(
	idSchema,
	z
		.strictObject({
			retired: z.literal(true).optional(),
			replacements: z
				.array(idSchema)
				.min(1)
				.refine(
					(ids) => new Set(ids).size === ids.length,
					'Duplicate replacement',
				)
				.optional(),
		})
		.refine(
			(entry) => entry.retired || entry.replacements,
			'Expected retirement or replacements',
		),
);
export const familyTagsSchema = z.record(tagIdSchema, z.array(idSchema).min(1));
export const familyOverridesSchema = z.record(
	idSchema,
	z
		.strictObject({
			homepage: ProjectHomepageSchema.optional(),
			donation: ProjectDonationSchema.extend({
				repository: z.url({ protocol: /^https$/ }),
			}).optional(),
			languages: z.array(languageIdSchema).optional(),
			previewSubset: idSchema.optional(),
			sampleText: sampleTextSchema.optional(),
			previewContext: previewContextSchema.optional(),
		})
		.refine(
			(value) =>
				value.homepage !== undefined ||
				value.donation !== undefined ||
				value.languages !== undefined ||
				value.previewSubset !== undefined ||
				value.sampleText !== undefined ||
				value.previewContext !== undefined,
			{
				message:
					'must override homepage, donation, languages, preview subset, sample text, or preview context',
			},
		),
);

const archivedFileSchema = z.strictObject({
	path: sourcePathSchema,
	size: z.number().int().nonnegative(),
	sha256: sha256Schema,
});

export const archiveManifestSchema = z.strictObject({
	schemaVersion: z.literal(1),
	registryRevision: revisionSchema,
	registry: z.array(archivedFileSchema),
	indexedViews: z.literal(true).optional(),
	views: z.array(archivedFileSchema),
	sources: z.array(
		z.strictObject({
			size: z.number().int().nonnegative(),
			sha256: sha256Schema,
		}),
	),
});

const sourceFileSchema = z.strictObject({
	path: sourcePathSchema.refine((path) => /\.(?:otf|ttf)$/i.test(path), {
		message: 'must be a TTF or OTF',
	}),
	sha256: sha256Schema,
	size: z.number().int().nonnegative(),
	variant: staticVariantSchema.optional(),
});

const axisSchema = z.strictObject({
	tag: z.string().length(4),
	min: finiteNumberSchema,
	max: finiteNumberSchema,
	default: finiteNumberSchema,
});

const weightSchema = z.union([
	finiteNumberSchema,
	z.strictObject({
		min: finiteNumberSchema,
		max: finiteNumberSchema,
		default: finiteNumberSchema,
	}),
]);

const sourceInspectionSchema = z.strictObject({
	fontVersion: z.string().min(1).nullable(),
	glyphs: z.number().int().positive(),
	weight: weightSchema,
	style: z.enum(['normal', 'italic', 'oblique']),
	axes: z.array(axisSchema),
	codepoints: z.number().int().positive(),
	unicodeRange: UnicodeRangeSchema.min(1),
	features: z.strictObject({
		gsub: z.array(z.string().length(4)),
		gpos: z.array(z.string().length(4)),
	}),
	outline: z.enum(['glyf', 'cff', 'cff2', 'bitmap']),
	colorTables: z.array(z.string().length(4)),
});

export const familySchema = z.strictObject({
	family: z.string().min(1),
	status: z.enum(['active', 'deprecated']),
	provenance: z.discriminatedUnion('type', [
		z.strictObject({
			type: z.literal('github'),
			repository: githubRepositorySchema,
			revision: revisionSchema,
			directory: sourcePathSchema,
			rfn: RfnReferenceSchema.optional(),
		}),
		z.strictObject({
			type: z.literal('registry'),
			rfn: RfnReferenceSchema.optional(),
		}),
	]),
	displayName: z.string().min(1).optional(),
	classifications: classificationsSchema,
	tags: z.array(tagIdSchema).default([]),
	languages: z.array(languageIdSchema),
	primaryLanguage: languageIdSchema.optional(),
	primaryScript: scriptSchema.optional(),
	previewSubset: idSchema.optional(),
	sampleText: sampleTextSchema.optional(),
	previewContext: previewContextSchema.optional(),
	designer: z.string().min(1).optional(),
	dateAdded: dateSchema.optional(),
	sourceModified: dateSchema,
	license: z.strictObject({
		id: z.string().min(1),
		url: z.url({ protocol: /^https$/ }),
		attribution: z.string().min(1).optional(),
	}),
	project: z
		.strictObject({
			repository: z.url({ protocol: /^https$/ }),
			revision: z.string().min(1).optional(),
			homepage: ProjectHomepageSchema.optional(),
			donation: ProjectDonationSchema.optional(),
		})
		.optional(),
	sources: z
		.array(sourceFileSchema.extend({ inspection: sourceInspectionSchema }))
		.min(1),
});

export const familyIconsSchema = z.strictObject({
	inputModes: z.array(z.enum(['codepoint', 'name-ligature'])).min(1),
	icons: z
		.array(
			z.strictObject({
				name: z.string().min(1).regex(/^\S+$/),
				codepoint: unicodeScalarSchema,
				categories: z.array(idSchema).min(1).optional(),
			}),
		)
		.min(1),
	categoriesSource: z
		.strictObject({
			revision: revisionSchema,
			path: sourcePathSchema,
			sha256: sha256Schema,
		})
		.optional(),
	source: z.strictObject({
		revision: revisionSchema,
		path: sourcePathSchema,
		sha256: sha256Schema,
	}),
});

export const sourceFamilySchema = familySchema
	.omit({
		status: true,
		provenance: true,
		sourceModified: true,
		sources: true,
	})
	.extend({
		id: idSchema,
		languages: familySchema.shape.languages.optional(),
		sourceFiles: z
			.array(
				z.strictObject({
					path: sourcePathSchema.refine(
						(path) => /^files\/.+\.(?:otf|ttf)$/i.test(path),
						{ message: 'must be a TTF or OTF under files/' },
					),
					variant: staticVariantSchema.optional(),
				}),
			)
			.min(1),
	});

const variableDistributionSchema = z.strictObject({
	axisKey: z.union([z.literal('standard'), z.string().length(4)]),
	style: fontStyleSchema,
});

const subsetDistributionSchema = z.strictObject({
	includeExtra: z.literal(true).optional(),
	defaultSubset: idSchema,
	subsets: z
		.array(z.strictObject({ id: idSchema, definition: idSchema }))
		.min(1),
	slicing: z
		.strictObject({ definition: idSchema, subset: idSchema })
		.optional(),
});

export const familyDistributionSchema = z
	.strictObject({
		static: z.array(staticVariantSchema).min(1).optional(),
		variable: z.array(variableDistributionSchema).min(1).optional(),
		characters: z.union([z.literal('all'), subsetDistributionSchema]),
		axisDefaults: AxisDefaultsSchema.optional(),
		omitExtra: OmitExtraSchema.optional(),
	})
	.refine((value) => value.static || value.variable, {
		message: 'must declare static or variable packages',
	})
	.refine(
		(value) => value.omitExtra?.every((kind) => value[kind]) ?? true,
		'Cannot omit extra for an undeclared output',
	);

export const sliceIdSchema = z.string().regex(/^[1-9]\d*$/);

export const subsetDefinitionSchema = z.strictObject({
	unicodeRange: UnicodeRangeSchema,
	slices: z
		.array(
			z.strictObject({
				id: sliceIdSchema,
				unicodeRange: UnicodeRangeSchema,
			}),
		)
		.optional(),
	source: z.discriminatedUnion('upstream', [
		z.strictObject({
			upstream: z.literal('namFiles'),
			revision: revisionSchema,
			path: sourcePathSchema,
			sha256: sha256Schema,
		}),
		z.strictObject({
			upstream: z.literal('googleFontsCss'),
			url: z.url(),
			sha256: sha256Schema,
		}),
	]),
});

export const axisRegistrySchema = z.record(
	z.string().length(4),
	z.strictObject({
		name: z.string().min(1),
		description: z.string(),
		min: finiteNumberSchema,
		max: finiteNumberSchema,
		default: finiteNumberSchema,
		precision: z.number().int(),
	}),
);

const labelSchema = z.strictObject({ label: z.string().min(1) });

export const taxonomySchema = z.strictObject({
	classifications: z.record(fontClassificationSchema, labelSchema),
	tagGroups: z.record(idSchema, labelSchema),
	tags: z.record(tagIdSchema, labelSchema),
});

export type Family = z.infer<typeof familySchema>;
export type FamilyOverrides = z.infer<typeof familyOverridesSchema>;
export type FamilyProvider = z.infer<typeof familyProviderSchema>;
export type FamilySource = Family['sources'][number];
export type FamilyDistribution = z.infer<typeof familyDistributionSchema>;
export type LanguageCatalog = z.infer<typeof languageCatalogSchema>;
export type DeprecationRegistry = z.infer<typeof deprecationRegistrySchema>;
export type SourceFamily = z.infer<typeof sourceFamilySchema>;
export type SubsetDefinition = z.infer<typeof subsetDefinitionSchema>;
export type Taxonomy = z.infer<typeof taxonomySchema>;
