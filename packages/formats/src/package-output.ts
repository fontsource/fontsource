import { z } from 'zod';

const FontStyleSchema = z.union([
	z.enum(['normal', 'italic']),
	z.templateLiteral(['oblique ', z.number(), 'deg']),
	z.templateLiteral(['oblique ', z.number(), 'deg ', z.number(), 'deg']),
]);

// Published package data is a versioned contract, independent of today's catalog.
const FaceSchema = z.object({
	subset: z.string(),
	weight: z.union([z.number(), z.string()]),
	style: FontStyleSchema,
	variantStyle: FontStyleSchema.optional(),
	unicodeRange: z.string(),
	sliceIndex: z.number().int().nonnegative(),
	isVariable: z.boolean(),
	axisKey: z.string().optional(),
	axes: z
		.array(
			z
				.object({
					tag: z.string().length(4),
					min: z.number(),
					max: z.number(),
					default: z.number(),
				})
				.refine(({ min, max, default: value }) => min <= value && value <= max),
		)
		.optional(),
	stretch: z.string().nullable().optional(),
	sources: z
		.array(
			z.object({
				// Basenames are interpolated into public URLs; reject paths and URL syntax.
				filename: z
					.string()
					.regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*\.(woff2|woff|ttf)$/),
				format: z.enum(['woff2', 'woff', 'ttf']),
				tech: z.enum(['color-COLRv1', 'color-SVG']).optional(),
			}),
		)
		.min(1),
});

export const PackageOutputSchema = z
	.object({
		schemaVersion: z.literal(1),
		family: z.string().min(1),
		sourceModified: z.iso.date(),
		faces: z.array(FaceSchema).min(1),
		entrypoints: z.record(
			z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*\.css$/),
			z.array(z.number().int().nonnegative()).min(1),
		),
	})
	.refine(
		({ faces, entrypoints }) =>
			Object.hasOwn(entrypoints, 'index.css') &&
			Object.values(entrypoints).every((indices) =>
				indices.every((index) => index < faces.length),
			),
		'Invalid CSS entrypoint references',
	);

export type PackageOutputManifest = z.infer<typeof PackageOutputSchema>;

export function packageOutput(
	{
		family,
		sourceModified,
	}: Pick<PackageOutputManifest, 'family' | 'sourceModified'>,
	{ faces, entrypoints }: Pick<PackageOutputManifest, 'faces' | 'entrypoints'>,
) {
	return PackageOutputSchema.parse({
		schemaVersion: 1,
		family,
		sourceModified,
		faces,
		entrypoints,
	});
}

export const matchesPackageScope = (
	manifest: PackageOutputManifest,
	id: string,
	variable: boolean,
) =>
	manifest.faces.every(
		(face) =>
			face.isVariable === variable &&
			face.sources.every(
				(source) =>
					source.format === 'woff2' &&
					source.filename.startsWith(`${id}-`) &&
					source.filename.endsWith('.woff2'),
			),
	);
