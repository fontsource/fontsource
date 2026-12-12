import type { Context } from 'hono';
import type { z } from 'zod';

import { RegistryFamiliesSchema } from '../../../../../../registry/views.ts';
import type { AppEnv } from '../../../env.ts';
import type {
	FontPackageRequestSchema,
	FontPackageResponseSchema,
} from '../../../schemas/metadata.ts';
import { readRegistryView } from '../../registry/handler.ts';
import { getFontById, getPublishedPackages } from '../store.ts';

/** Resolve only promoted packages, preserving the existing variable preference. */
export const resolveFontPackages = async (
	c: Context<AppEnv>,
	{ ids, includeRegistry }: z.infer<typeof FontPackageRequestSchema>,
): Promise<Response> => {
	const [published, families] = await Promise.all([
		getPublishedPackages(c),
		readRegistryView(c, 'families.json', RegistryFamiliesSchema),
	]);
	const byId = new Map(families.map((family) => [family.id, family]));
	const items: z.infer<typeof FontPackageResponseSchema>['items'] = [];
	const failedIds: string[] = [];
	for (const id of new Set(ids)) {
		const registry = byId.get(id);
		const entry = published[id];
		const version = entry?.variable ?? entry?.static;
		// A few published V5 families predate the source registry.
		const family =
			registry?.family ??
			(version && Number(version.split('.')[0]) < 6
				? (await getFontById(c, id))?.family
				: undefined);
		if (!family || !version) {
			failedIds.push(id);
			continue;
		}
		const variable = Boolean(entry.variable);
		items.push({
			id,
			packageName: `@fontsource${variable ? '-variable' : ''}/${id}`,
			packageVersion: version,
			versions: entry,
			registry: includeRegistry ? registry : undefined,
			fontFamily: variable ? `${family} Variable` : family,
		});
	}
	return c.json({ items, failedIds });
};
