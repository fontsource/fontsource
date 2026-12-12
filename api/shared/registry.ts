import { z } from 'zod';

import { IdSchema, Sha256Schema } from '../../registry/views.ts';

export const RegistrySourceParamSchema = z.object({
	sha256: Sha256Schema.describe('Archived source font SHA-256 digest'),
});

export const RegistryIdParamSchema = z.object({
	id: IdSchema.describe('Registry family or subset identifier'),
});
