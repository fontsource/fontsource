import { RevisionSchema } from '@fontsource-utils/formats/registry';
import { RegistryFamilyDetailSchema } from '@fontsource-utils/formats/views';
import { z } from 'zod';

// Keep the source inventory and its license together, without build settings.
export const RegistryFamilySourcesSchema = z
	.object(RegistryFamilyDetailSchema.shape)
	.pick({
		id: true,
		family: true,
		license: true,
		previewSource: true,
		sources: true,
		symbols: true,
	});

export const RegistryQuerySchema = z.object({
	revision: RevisionSchema.optional().describe(
		'Completed registry snapshot revision. Omit to use the current snapshot. Pass the X-Registry-Revision response header on subsequent requests to read the same snapshot.',
	),
});
