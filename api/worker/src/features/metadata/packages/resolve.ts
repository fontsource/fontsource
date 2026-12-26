import { hasPackageManifest } from '@fontsource-utils/registry/published-packages';
import { RegistryFamiliesSchema } from '@fontsource-utils/registry/views';
import { logger } from '@fontsource-utils/telemetry/logger';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import limitConcur from 'limit-concur';
import type { z } from 'zod';

import type { AppEnv } from '../../../env.ts';
import type {
	FontPackageRequestSchema,
	FontPackageResponseSchema,
} from '../../../schemas/metadata.ts';
import { readRegistryView } from '../../registry/views.ts';
import { getPublishedPackages, legacyCatalog } from '../store.ts';
import { readSummary } from './output.ts';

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
	let legacy: ReturnType<typeof legacyCatalog> | undefined;
	const ids = [...new Set(requestedIds)];
	let unexpectedFailures = 0;
	let lastError: unknown;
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
				await readSummary(c, id, version, variable).catch((error: unknown) => {
					if (!(error instanceof HTTPException && error.status === 404)) {
						unexpectedFailures++;
						lastError = error;
					}
					return undefined;
				})
			)?.metadata.family;
		} else {
			legacy ??= legacyCatalog(c.env);
			family = (await legacy)[id]?.family ?? summaries.get(id)?.family;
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
	if (unexpectedFailures && !c.req.raw.signal.aborted) {
		const fields = {
			operation: 'packages.resolve',
			requested: ids.length,
			resolved: items.length,
			unexpectedFailures,
		};
		if (items.length) {
			logger.warn('Some package metadata unavailable', fields);
		} else {
			logger.error(lastError, fields);
		}
	}
	return { items, failedIds };
};
