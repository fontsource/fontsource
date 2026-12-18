import { hasPackageManifest } from '@fontsource-utils/registry/published-packages';
import { RegistryFamiliesSchema } from '@fontsource-utils/registry/views';
import type { Context } from 'hono';
import limitConcur from 'limit-concur';
import type { z } from 'zod';

import type { AppEnv } from '../../../env.ts';
import type {
	FontPackageRequestSchema,
	FontPackageResponseSchema,
} from '../../../schemas/metadata.ts';
import { readRegistryView } from '../../registry/views.ts';
import { getFontIndex, getPublishedPackages } from '../store.ts';
import { readPackageMetadata } from './output.ts';

/** Resolve only promoted packages, preserving the existing variable preference. */
export const resolveFontPackages = async (
	c: Context<AppEnv>,
	{
		ids: requestedIds,
		includeRegistry,
	}: z.infer<typeof FontPackageRequestSchema>,
): Promise<z.infer<typeof FontPackageResponseSchema>> => {
	const [published, families] = await Promise.all([
		getPublishedPackages(c),
		includeRegistry
			? readRegistryView(
					c.env.REGISTRY,
					'families.json',
					RegistryFamiliesSchema,
				)
			: [],
	]);
	const summaries = new Map(families.map((family) => [family.id, family]));
	let legacy: ReturnType<typeof getFontIndex> | undefined;
	const ids = [...new Set(requestedIds)];
	const resolve = limitConcur(6, async (id: string) => {
		const versions = published[id];
		const version = versions?.variable ?? versions?.static;
		if (!version) {
			return;
		}
		const variable = Boolean(versions.variable);
		let family: string | undefined;
		if (hasPackageManifest(version)) {
			family = (
				await readPackageMetadata(id, version, variable).catch(() => undefined)
			)?.family;
		} else {
			legacy ??= getFontIndex(c);
			family =
				(await legacy).find((font) => font.id === id)?.family ??
				summaries.get(id)?.family;
		}
		if (!family) {
			return;
		}
		return {
			id,
			packageName: `@fontsource${variable ? '-variable' : ''}/${id}`,
			packageVersion: version,
			versions,
			registry: summaries.get(id),
			fontFamily: variable ? `${family} Variable` : family,
		};
	});
	const results = await Promise.all(ids.map((id) => resolve(id)));
	const items: z.infer<typeof FontPackageResponseSchema>['items'] =
		results.filter((item) => item !== undefined);
	const failedIds = ids.filter((_, index) => !results[index]);
	return { items, failedIds };
};
