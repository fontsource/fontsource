import { z } from 'zod';

import { IdSchema, Sha256Schema } from './views.ts';

export const RevisionSchema = z.string().regex(/^[0-9a-f]{40}$/);

export const CurrentSnapshotSchema = z.strictObject({
	schemaVersion: z.literal(1),
	registryRevision: RevisionSchema,
});

export const PreparedCatalogSchema = z
	.record(IdSchema, Sha256Schema)
	.refine(
		(entries) => Object.keys(entries).length > 0,
		'Empty prepared catalog',
	);

export const RegistrySourceParamSchema = z.object({
	sha256: Sha256Schema.describe('Archived source font SHA-256 digest'),
});

export const RegistryIdParamSchema = z.object({
	id: IdSchema.describe('Registry family or subset identifier'),
});
