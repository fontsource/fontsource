import {
	FONT_CATEGORIES,
	FONT_STYLES,
	FONT_TYPES,
} from '@fontsource-utils/registry/legacy-catalog';
import { RegistryFamiliesSchema } from '@fontsource-utils/registry/views';
import { z } from 'zod';

const AxisValueSchema = z.object({
	default: z.string().describe('Default value of the axis.'),
	min: z.string().describe('Minimum value supported by this family.'),
	max: z.string().describe('Maximum value supported by this family.'),
	step: z.string().describe('Increment between values on this axis.'),
});

const VariableAxesSchema = z.record(z.string(), AxisValueSchema);

const fontExample = {
	id: 'abel',
	family: 'Abel',
	subsets: ['latin'],
	weights: [400],
	styles: ['normal'],
	defSubset: 'latin',
	variable: false,
	lastModified: '2024-01-01',
	category: 'sans-serif',
	license: 'OFL-1.1',
	type: 'google',
};

export const FontListItemSchema = z
	.object({
		id: z.string().describe('Font ID used in API requests and package names.'),
		family: z.string().describe('Font family name.'),
		subsets: z
			.array(z.string())
			.describe('Unicode subsets available for this family.'),
		weights: z
			.array(z.number().int())
			.describe(
				'Available font weights. A weight may not be available in every style.',
			),
		styles: z.array(z.enum(FONT_STYLES)).describe('Available font styles.'),
		defSubset: z.string().describe('Default subset for the family.'),
		variable: z.boolean().describe('Whether the family has a variable font.'),
		lastModified: z.string().describe('Date the font was last modified.'),
		category: z.enum(FONT_CATEGORIES).describe('Font category.'),
		license: z.string().describe('License identifier.'),
		type: z.enum(FONT_TYPES).describe('Font source.'),
	})
	.meta({ examples: [fontExample] });

const FontVariantUrlsSchema = z.object({
	woff2: z.string(),
	woff: z.string(),
	ttf: z.string(),
});

const FontVariantsSchema = z.record(
	z.string(),
	z.record(
		z.string(),
		z.record(z.string(), z.object({ url: FontVariantUrlsSchema })),
	),
);

export const FontDetailSchema = FontListItemSchema.extend({
	version: z
		.string()
		.describe('Upstream font version, not the npm package version.'),
	source: z.string().describe('URL of the font source.'),
	npmVersion: z
		.string()
		.optional()
		.describe('npm package version, when available.'),
	unicodeRange: z
		.record(z.string(), z.string())
		.describe('CSS Unicode ranges keyed by subset.'),
	variants: FontVariantsSchema.describe(
		'Available static V5 files, keyed by weight, style and subset. An empty object means no compatible files are available.',
	),
}).meta({
	examples: [
		{
			...fontExample,
			version: 'v12',
			source: 'https://fonts.google.com/specimen/Abel',
			npmVersion: '5.0.0',
			unicodeRange: { latin: 'U+0000-00FF' },
			variants: {
				'400': {
					normal: {
						latin: {
							url: {
								woff2:
									'https://cdn.jsdelivr.net/fontsource/fonts/abel@5.0.0/latin-400-normal.woff2',
								woff: 'https://cdn.jsdelivr.net/fontsource/fonts/abel@5.0.0/latin-400-normal.woff',
								ttf: 'https://cdn.jsdelivr.net/fontsource/fonts/abel@5.0.0/latin-400-normal.ttf',
							},
						},
					},
				},
			},
		},
	],
});

export const VariableFontDetailSchema = z.object({
	family: z.string().describe('Font family name.'),
	axes: VariableAxesSchema.describe(
		'Axis values keyed by tag, such as `wght` for weight. Values are returned as strings.',
	),
});

export const VariableCatalogSchema = z.record(
	z.string(),
	VariableFontDetailSchema,
);

const DownloadStatsSchema = z.object({
	npmDownloadTotal: z.number().int().describe('Total npm downloads.'),
	npmDownloadMonthly: z.number().int().describe('Monthly npm downloads.'),
	jsDelivrHitsTotal: z.number().int().describe('Total requests to jsDelivr.'),
	jsDelivrHitsMonthly: z
		.number()
		.int()
		.describe('Monthly requests to jsDelivr.'),
});

export const StatsResponseSchema = z.object({
	total: DownloadStatsSchema.describe(
		'Combined counts for both package types.',
	),
	static: DownloadStatsSchema.describe('Counts for the static package.'),
	variable: DownloadStatsSchema.optional().describe(
		'Counts for the variable package, if available.',
	),
});

export const StatsMapSchema = z.record(z.string(), StatsResponseSchema);

export const StatsBadgeMetricSchema = z.enum([
	'npm-monthly',
	'npm-total',
	'jsdelivr-monthly',
	'jsdelivr-total',
]);

export const StatsBadgeSchema = z.object({
	schemaVersion: z.literal(1),
	label: z.string(),
	message: z.string(),
	color: z.string(),
});

const AxisRegistryEntrySchema = z.object({
	name: z.string(),
	description: z.string(),
	min: z.number(),
	max: z.number(),
	default: z.number(),
	precision: z.number(),
});

export const AxisRegistryCatalogSchema = z.record(
	z.string(),
	AxisRegistryEntrySchema,
);

export const VersionResponseSchema = z.object({
	latest: z.string().describe('Latest static package version.'),
	static: z.array(z.string()).describe('Published static package versions.'),
	latestVariable: z
		.string()
		.optional()
		.describe('Latest variable package version, if available.'),
	variable: z
		.array(z.string())
		.optional()
		.describe('Published variable package versions, if available.'),
});

export const FontPackageRequestSchema = z.object({
	ids: z
		.array(z.string().min(1))
		.max(100)
		.meta({ examples: [['cardo', 'inter']] }),
	includeRegistry: z
		.boolean()
		.optional()
		.describe('Include each available registry family summary'),
});

const FontPackageItemSchema = z.object({
	registry: RegistryFamiliesSchema.element.optional(),
	id: z.string(),
	packageName: z.string(),
	packageVersion: z.string(),
	versions: z.object({
		static: z.string().optional(),
		variable: z.string().optional(),
	}),
	fontFamily: z.string(),
});

export const FontPackageResponseSchema = z.object({
	items: z.array(FontPackageItemSchema),
	failedIds: z.array(z.string()),
});

export const FontlistResponseSchema = z.record(
	z.string(),
	z.union([z.string(), z.array(z.string()), z.array(z.number()), z.boolean()]),
);

export const FontlistQuerySchema = z
	.object({
		family: z.string().optional().describe('Return family names'),
		subsets: z.string().optional().describe('Return available subsets'),
		weights: z.string().optional().describe('Return available weights'),
		styles: z.string().optional().describe('Return available styles'),
		variable: z
			.string()
			.optional()
			.describe('Return whether each family has a variable font'),
		lastModified: z.string().optional().describe('Return last modified dates'),
		category: z.string().optional().describe('Return font categories'),
		version: z.string().optional().describe('Return upstream font versions'),
		type: z.string().optional().describe('Return font sources (default)'),
	})
	.describe(
		'Only one query parameter may be used at a time. Defaults to "type" when none is supplied.',
	);

export const FontFilterQuerySchema = z.object({
	id: z.string().optional().describe('Filter by font ID'),
	family: z.string().optional().describe('Filter by family name'),
	subsets: z
		.string()
		.optional()
		.describe('Comma-separated subset values to filter by'),
	weights: z
		.string()
		.optional()
		.describe('Comma-separated weight values to filter by'),
	styles: z
		.string()
		.optional()
		.describe('Comma-separated style values to filter by'),
	defSubset: z.string().optional().describe('Filter by default subset'),
	variable: z
		.string()
		.optional()
		.describe('Filter by variable status ("true" or "false")'),
	lastModified: z.string().optional().describe('Filter by last modified date'),
	category: z.string().optional().describe('Filter by category'),
	license: z.string().optional().describe('Filter by license type'),
	type: z.string().optional().describe('Filter by font type'),
});

export type FontListItem = z.infer<typeof FontListItemSchema>;
export type FontDetail = z.infer<typeof FontDetailSchema>;
export type VariableCatalog = z.infer<typeof VariableCatalogSchema>;
export type VersionResponse = z.infer<typeof VersionResponseSchema>;
export type FontListQueryKey = keyof typeof FontlistQuerySchema.shape;
export type FontFilterQueryKey = keyof typeof FontFilterQuerySchema.shape;

export const AxisRegistryQuerySchema = z.object({
	tag: z
		.union([z.string(), z.array(z.string())])
		.optional()
		.describe(
			'Filter by axis tag(s). Supports repeated params and comma-separated values.',
		),
	name: z
		.union([z.string(), z.array(z.string())])
		.optional()
		.describe(
			'Filter by axis name(s). Supports repeated params and comma-separated values.',
		),
});
