import { PackageVersionSchema } from '@fontsource-utils/formats/published-packages';
import { RegistryIdParamSchema } from '@fontsource-utils/formats/registry';
import { z } from 'zod';

/** Shared error envelope matching the legacy JSON error response shape. */
const ErrorResponseSchema = z.object({
	status: z.number().int().describe('HTTP status code'),
	error: z.string().describe('Human-readable error message'),
});

// Media-type examples are displayed alongside the schema in Swagger and Fumadocs.
export const jsonExample = <T>(schema: z.ZodType<T>, example: NoInfer<T>) => ({
	content: { 'application/json': { schema, example } },
});

export const errorExample = (status: number, error: string) =>
	jsonExample(ErrorResponseSchema, { status, error });

// The shared SemVer refinement rejects ranges and tags but does not emit JSON Schema.
export const ExactVersionSchema = PackageVersionSchema.describe(
	'Exact semantic version, including any prerelease or build suffix. Tags and ranges are not accepted.',
).meta({
	format: 'semver',
	examples: ['6.0.0'],
});

/** Path parameter for routes accepting a single font family identifier. */
export const IdParamSchema = z.object({
	id: z
		.string()
		.min(1)
		.describe('Font family identifier (e.g. "roboto", "open-sans")')
		.meta({ examples: ['inter'] }),
});

export const FamilyParamSchema = RegistryIdParamSchema.extend({
	id: RegistryIdParamSchema.shape.id.meta({ examples: ['cardo'] }),
});

/** Path parameters for CDN asset routes. */
export const TagFileParamSchema = z.object({
	tag: z
		.string()
		.min(1)
		.describe('Font tag in the format "{id}@{version}" or "{id}:vf@{version}"')
		.meta({
			pattern: '^[^:@]+(?::vf)?@[^@]+$',
			examples: ['cardo@latest', 'inter:vf@latest'],
		}),
	file: z
		.string()
		.min(1)
		.describe('Binary asset filename (e.g. "latin-400-normal.woff2")')
		.meta({
			pattern: '\\.(woff2?|ttf|otf|zip)$',
			examples: ['latin-400-normal.woff2'],
		}),
});

/** Path parameters for the legacy file redirect endpoint. */
export const FileRedirectParamSchema = FamilyParamSchema.extend({
	file: z
		.string()
		.min(1)
		.describe('Asset filename or "download.zip"')
		.meta({ examples: ['latin-400-normal.woff2'] }),
});
