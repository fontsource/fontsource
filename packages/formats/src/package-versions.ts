import { z } from 'zod';

// Keep the family response shape independent of release validation.
export const familyPackages = (version: z.ZodString) =>
	z.object({
		static: version.optional(),
		variable: version.optional(),
	});

export const FamilyPackagesSchema = familyPackages(z.string());
