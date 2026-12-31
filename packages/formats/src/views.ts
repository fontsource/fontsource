import * as css from '@ayuhito/unicode-set/css';
import * as hex from '@ayuhito/unicode-set/hex';
import { z } from 'zod';

import { packageKinds } from './package-kinds.ts';

export const REGISTRY_PREVIEW_VERSION = 1;

export const IdSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const LanguageIdSchema = z
	.string()
	.regex(/^[a-z][a-z0-9]*(?:[-_][A-Za-z0-9]+)*$/);
export const TagIdSchema = z
	.string()
	.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const Sha256Schema = z.string().regex(/^[0-9a-f]{64}$/);
export const ClassificationSchema = z.enum([
	'serif',
	'sans-serif',
	'slab-serif',
	'display',
	'handwriting',
	'monospace',
	'symbols',
]);
export const UnicodeScalarSchema = z
	.number()
	.int()
	.min(0)
	.max(0x10ffff)
	.refine((value) => value < 0xd800 || value > 0xdfff, {
		message: 'must not be a Unicode surrogate',
	});
export const ScriptSchema = z.string().regex(/^[A-Z][a-z]{3}$/);
const SymbolInputModeSchema = z.enum(['codepoint', 'name-ligature']);

export const SampleTextSchema = z.strictObject({
	short: z.string().min(1).describe('Compact preview text'),
	long: z.string().min(1).describe('Extended preview text').optional(),
});

const RangeShape = {
	min: z.number(),
	max: z.number(),
	default: z.number(),
};

export const AxisSchema = z.strictObject({
	tag: z.string().length(4),
	...RangeShape,
});

export const WeightSchema = z.union([z.number(), z.strictObject(RangeShape)]);
export const DeclaredVariantSchema = z.strictObject({
	weight: z.number().int().min(1).max(1000),
	style: z.enum(['normal', 'italic']),
});
export const VariableVariantSchema = z.strictObject({
	axisKey: z.union([z.literal('standard'), z.string().length(4)]),
	style: DeclaredVariantSchema.shape.style,
});
const CharacterDistributionSchema = z.discriminatedUnion('type', [
	z.strictObject({ type: z.literal('all') }),
	z.strictObject({
		type: z.literal('subsets'),
		includeExtra: z.literal(true).optional(),
		defaultSubset: IdSchema,
		subsets: z
			.array(z.strictObject({ id: IdSchema, definition: IdSchema }))
			.min(1),
		slicing: IdSchema.optional(),
		slicingSubset: IdSchema.optional(),
	}),
]);
export const AxisDefaultsSchema = z.record(AxisSchema.shape.tag, z.number());
export const OmitExtraSchema = z
	.array(z.enum(packageKinds))
	.min(1)
	.max(packageKinds.length)
	.refine(
		(kinds) => new Set(kinds).size === kinds.length,
		'Duplicate extra exclusion',
	);
const RegistryDistributionSchema = z
	.strictObject({
		static: z
			.array(DeclaredVariantSchema.extend({ source: Sha256Schema }))
			.min(1)
			.optional(),
		variable: z
			.array(VariableVariantSchema.extend({ source: Sha256Schema }))
			.min(1)
			.optional(),
		characters: CharacterDistributionSchema,
		omitExtra: OmitExtraSchema.optional(),
	})
	.refine((value) => value.static || value.variable, {
		message: 'must declare static or variable outputs',
	})
	.refine(
		(value) => value.omitExtra?.every((kind) => value[kind]) ?? true,
		'Cannot omit extra for an undeclared output',
	);

const PreviewContextSchema = z.strictObject({
	fallbackFamilies: z.array(z.string().min(1)).min(1),
});

const FamilySummarySchema = z.strictObject({
	id: IdSchema,
	family: z.string(),
	displayName: z.string().optional(),
	provider: IdSchema,
	status: z.enum(['active', 'deprecated']),
	replacedBy: IdSchema.optional(),
	deprecation: z
		.strictObject({
			retired: z.boolean(),
			replacements: z.array(
				z.strictObject({ id: IdSchema, family: z.string() }),
			),
		})
		.optional(),
	classifications: z.array(ClassificationSchema).min(1),
	tags: z.array(TagIdSchema),
	sourceModified: z.iso.date(),
	axes: z.array(z.string().length(4)),
	primaryLanguage: LanguageIdSchema.optional(),
	primaryScript: ScriptSchema.optional(),
	primaryDirection: z.enum(['ltr', 'rtl']).optional(),
	previewSubset: IdSchema.optional().describe(
		'Reviewed package subset for previews and default acquisition',
	),
	sampleText: SampleTextSchema.optional(),
	previewContext: PreviewContextSchema.optional().describe(
		'Fallback families needed to demonstrate the font in its intended context',
	),
	designer: z.string().optional(),
	license: z
		.strictObject({
			id: z.string(),
			url: z.url(),
		})
		.optional(),
});

export const RfnReferenceSchema = z.strictObject({
	agreement: z.string().regex(/^RFN-[0-9]{4,}$/),
});

const RegistryProvenanceSchema = z.discriminatedUnion('type', [
	z.strictObject({
		type: z.literal('github'),
		repository: z.url().describe('Repository containing the archived sources'),
		revision: z.string().min(1).describe('Pinned repository revision'),
		rfn: RfnReferenceSchema.optional(),
	}),
	z.strictObject({
		type: z.literal('registry'),
		rfn: RfnReferenceSchema.optional(),
	}),
]);

const SourceCommonShape = {
	sha256: Sha256Schema,
	filename: z.string().min(1),
	path: z
		.string()
		.min(1)
		.describe('Provider-relative path within the provenance snapshot'),
	format: z.enum(['ttf', 'otf']),
	size: z.number().int().nonnegative(),
	downloadUrl: z.string().min(1).describe('Relative source download URL'),
	previewUrl: z
		.string()
		.min(1)
		.describe('Relative full-coverage WOFF2 preview URL')
		.optional(),
	capabilitiesUrl: z
		.string()
		.min(1)
		.describe('Relative source capabilities URL'),
	fontVersion: z.string().nullable(),
	glyphCount: z.number().int().positive().describe('Total source glyphs'),
	codepointCount: z
		.number()
		.int()
		.positive()
		.describe('Mapped Unicode codepoints in the source'),
	style: z
		.enum(['normal', 'italic', 'oblique'])
		.describe('Inspected font style'),
	declaredVariant: DeclaredVariantSchema.optional().describe(
		'Provider-declared weight and style',
	),
};

const RegistrySourceSchema = z.discriminatedUnion('type', [
	z.strictObject({
		...SourceCommonShape,
		type: z.literal('static'),
		weight: z.number().describe('Inspected font weight'),
	}),
	z.strictObject({
		...SourceCommonShape,
		type: z.literal('variable'),
		weight: WeightSchema.describe('Inspected font weight or range'),
		axes: z.array(AxisSchema).min(1),
	}),
]);

const LocalizedContentSchema = z.strictObject({
	description: z.string().describe('Markdown family description').optional(),
	article: z.string().describe('Markdown family article').optional(),
});

export const ProjectHomepageSchema = z
	.url({ protocol: /^https$/ })
	.describe('HTTPS URL of the font family’s website or specimen');

export const ProjectDonationSchema = z.strictObject({
	name: z
		.string()
		.trim()
		.min(1)
		.describe('Recipient of voluntary contributions'),
	url: z
		.url({ protocol: /^https$/ })
		.refine((value) => {
			const url = URL.parse(value);
			return url && !url.username && !url.password;
		}, 'Donation links must not contain credentials')
		.describe('Official page for supporting this project'),
});

export const RegistryFamiliesSchema = z.array(FamilySummarySchema);

export const PreparedFamilySchema = FamilySummarySchema.extend({
	languages: z
		.array(LanguageIdSchema)
		.describe('Semantic language IDs, distinct from package subsets'),
	dateAdded: z.iso.date().optional(),
	license: z.strictObject({
		id: z.string(),
		url: z.url(),
		attribution: z.string().optional(),
		text: z.string().min(1).describe('Complete license text'),
	}),
	project: z
		.strictObject({
			repository: z.url(),
			revision: z.string().optional(),
			homepage: ProjectHomepageSchema.optional(),
			donation: ProjectDonationSchema.optional(),
		})
		.describe('Author-maintained upstream font project')
		.optional(),
	provenance: RegistryProvenanceSchema.describe(
		'Source snapshot ingested by Fontsource',
	),
	content: z.record(z.string().min(1), LocalizedContentSchema).optional(),
	symbols: z
		.strictObject({
			catalogUrl: z.string().min(1),
			inputModes: z.array(SymbolInputModeSchema).min(1),
		})
		.optional(),
	sources: z.array(RegistrySourceSchema).min(1),
	previewSource: Sha256Schema.describe(
		'Distributed source selected for default previews and source-scoped capability inspection',
	),
	distribution: RegistryDistributionSchema,
}).superRefine((family, context) => {
	const sourceExists = family.sources.some(
		(source) => source.sha256 === family.previewSource,
	);
	const isDistributed = [
		...(family.distribution.static ?? []),
		...(family.distribution.variable ?? []),
	].some((variant) => variant.source === family.previewSource);
	if (!sourceExists || !isDistributed) {
		context.addIssue({
			code: 'custom',
			message: 'previewSource must reference a distributed source',
			path: ['previewSource'],
		});
	}
	if (family.previewSubset) {
		if (
			family.distribution.characters.type !== 'subsets' ||
			!family.distribution.characters.subsets.some(
				(subset) => subset.id === family.previewSubset,
			)
		) {
			context.addIssue({
				code: 'custom',
				message: 'previewSubset must reference a distributed subset',
				path: ['previewSubset'],
			});
		}
	}
});

// Released CLIs validate prepared metadata strictly. Keep new build inputs
// in the registry family view, not the v1 download manifest.
export const RegistryFamilyDetailSchema = PreparedFamilySchema.safeExtend({
	distribution: RegistryDistributionSchema.safeExtend({
		axisDefaults: AxisDefaultsSchema.optional().describe(
			'Positions for omitted axes, keyed by case-sensitive OpenType tag',
		),
	}),
});

export type RegistryFamilyDetail = z.infer<typeof RegistryFamilyDetailSchema>;

const privateSourceFields = {
	downloadUrl: true,
	capabilitiesUrl: true,
	glyphCount: true,
	codepointCount: true,
} as const;
const [staticSource, variableSource] = RegistrySourceSchema.options;
export const PublicFamilySchema = z.strictObject({
	...PreparedFamilySchema.shape,
	distribution: z
		.strictObject(RegistryDistributionSchema.shape)
		.omit({ omitExtra: true }),
	symbols: RegistryFamilyDetailSchema.shape.symbols
		.unwrap()
		.omit({ catalogUrl: true })
		.optional(),
	sources: z
		.array(
			z.discriminatedUnion('type', [
				staticSource.omit(privateSourceFields),
				variableSource.omit(privateSourceFields),
			]),
		)
		.min(1),
});

// Preserve the version in the snapshot, even after a new preview encoder ships.
export function publicFamily({
	symbols,
	sources,
	distribution: { axisDefaults: _defaults, omitExtra: _omit, ...distribution },
	...family
}: RegistryFamilyDetail): z.infer<typeof PublicFamilySchema> {
	return {
		distribution,
		...family,
		symbols: symbols && { inputModes: symbols.inputModes },
		sources: sources.map(
			({
				downloadUrl: _download,
				capabilitiesUrl: _capabilities,
				glyphCount: _glyphs,
				codepointCount: _codepoints,
				previewUrl,
				...source
			}) => {
				if (!previewUrl) {
					return source;
				}
				const match =
					/^\/v1\/registry\/sources\/([a-f0-9]{64})\/preview\/([1-9]\d*)\.woff2$/.exec(
						previewUrl,
					);
				if (!match || match[1] !== source.sha256) {
					throw new Error('Invalid archived preview path');
				}
				return {
					...source,
					previewUrl: `/v1/sources/${source.sha256}/preview/${match[2]}.woff2`,
				};
			},
		),
	};
}

// Check only the required fields; new metadata must not invalidate old readers.
const { id, family, license, previewSource } = RegistryFamilyDetailSchema.shape;
const { sha256, filename, path, size } = SourceCommonShape;
const DownloadSourceSchema = z.object({
	sha256,
	filename,
	path,
	size,
	declaredVariant: z.object(DeclaredVariantSchema.shape).optional(),
});

export const RegistryFamilyDownloadsSchema = z.object({
	id,
	family,
	previewSource,
	license: z.object({ text: license.shape.text }),
	sources: z.array(DownloadSourceSchema).min(1),
});

export const RegistryFamilySymbolsSchema = z
	.array(
		z.strictObject({
			name: z.string().min(1).regex(/^\S+$/),
			codepoint: UnicodeScalarSchema,
			categories: z.array(IdSchema).min(1).optional(),
		}),
	)
	.min(1);

export const UnicodeRangeSchema = z
	.string()
	.regex(
		/^(?:U\+[0-9A-F]{4,6}(?:-[0-9A-F]{4,6})?(?:, U\+[0-9A-F]{4,6}(?:-[0-9A-F]{4,6})?)*)?$/,
	);

export const RegistrySourceCapabilitiesSchema = z.strictObject({
	glyphCount: z.number().int().positive(),
	codepointCount: z.number().int().positive(),
	unicodeRange: UnicodeRangeSchema.min(1),
	features: z.strictObject({
		gsub: z.array(z.string().length(4)),
		gpos: z.array(z.string().length(4)),
	}),
	outline: z.enum(['glyf', 'cff', 'cff2', 'bitmap']),
	colorTables: z.array(z.string().length(4)),
});

export const RegistrySubsetsSchema = z.array(IdSchema);

export const RegistryLanguageSchema = z.strictObject({
	id: LanguageIdSchema,
	language: z.string().min(1).describe('BCP 47 language subtag'),
	script: ScriptSchema.describe('ISO 15924 script code'),
	direction: z.enum(['ltr', 'rtl']).optional(),
	name: z.string().min(1),
	preferredName: z.string().min(1).optional(),
	autonym: z.string().min(1).optional(),
	sampleText: SampleTextSchema.optional(),
});

export const RegistryLanguagesSchema = z.array(RegistryLanguageSchema);

export const RegistrySubsetSchema = z.strictObject({
	id: IdSchema,
	unicodeRange: UnicodeRangeSchema,
	slices: z
		.array(z.strictObject({ id: z.string(), unicodeRange: UnicodeRangeSchema }))
		.optional(),
});

// Archived registry views and frozen CLI inputs predate CSS coverage.
const endpoint = z.string().regex(/^[0-9A-F]+$/);
const ranges = z.array(z.tuple([endpoint, endpoint]));
const legacySubset = z
	.strictObject({
		id: IdSchema,
		ranges,
		slices: z.array(z.strictObject({ id: z.string(), ranges })).optional(),
	})
	.transform(({ id, ranges, slices }) => ({
		id,
		unicodeRange: css.format(hex.parseRanges(ranges)),
		slices: slices?.map(({ id, ranges }) => ({
			id,
			unicodeRange: css.format(hex.parseRanges(ranges)),
		})),
	}));

export const StoredSubsetSchema = z.union([RegistrySubsetSchema, legacySubset]);

const AxisRegistryEntrySchema = z.strictObject({
	name: z.string(),
	description: z.string(),
	min: z.number(),
	max: z.number(),
	default: z.number(),
	precision: z.number(),
});

export const RegistryAxesSchema = z.record(
	z.string().length(4),
	AxisRegistryEntrySchema,
);

// Preserve the three historical v1 values, including name-based queries.
export function publicAxes(axes: z.infer<typeof RegistryAxesSchema>) {
	const result = { ...axes };
	if (axes.CTRS) {
		result.CTRS = { ...axes.CTRS, precision: 1 };
	}
	if (axes.CRSV) {
		result.CRSV = { ...axes.CRSV, name: 'On' };
	}
	if (axes.opsz) {
		result.opsz = { ...axes.opsz, min: 5 };
	}
	return result;
}

const TaxonomyLabelSchema = z.strictObject({ label: z.string().min(1) });

export const RegistryTaxonomySchema = z.strictObject({
	classifications: z.record(ClassificationSchema, TaxonomyLabelSchema),
	tagGroups: z.record(IdSchema, TaxonomyLabelSchema),
	tags: z.record(TagIdSchema, TaxonomyLabelSchema),
});
