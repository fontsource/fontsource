import { z } from 'zod';

import { sha256 } from '../content.ts';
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

// Keep the five root catalogs directly readable. Split the thousands of nested
// paths so a family lookup never needs the whole archive manifest.
export const VIEW_BUCKETS = 32;
export function viewIndexKey(revision: string, path: string | number) {
	const bucket =
		typeof path === 'number'
			? path
			: Number.parseInt(sha256(path).slice(0, 2), 16) % VIEW_BUCKETS;
	return `snapshots/${revision}/view-index/${bucket}.json`;
}
