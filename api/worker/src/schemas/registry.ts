import { RevisionSchema } from '@fontsource-utils/formats/registry';
import { z } from 'zod';

export const RegistryQuerySchema = z.object({
	revision: RevisionSchema.optional().describe(
		'Completed registry snapshot revision. Omit to use the current snapshot. Pass the X-Registry-Revision response header on subsequent requests to read the same snapshot.',
	),
});
