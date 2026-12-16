import type { FontCatalog } from '@fontsource-utils/registry/legacy-catalog';
import {
	type PublishedPackages,
	PublishedPackagesSchema,
} from '@fontsource-utils/registry/published-packages';
import { HTTPException } from 'hono/http-exception';

import {
	type AxisRegistry,
	type AxisRegistryItem,
	buildAxisRegistry,
} from '../../../../shared/axis-registry.ts';
import { fetchCachedJson } from '../../../../shared/upstream.ts';
import { KV_CACHE_TTLS, KV_KEYS, UPSTREAM_URLS } from '../../constants.ts';

// A KV miss may race Catalog Update. Never write a fallback over its selection.
export const fetchCatalog = () =>
	fetchCachedJson<FontCatalog>(UPSTREAM_URLS.catalog, KV_CACHE_TTLS.metadata);

/**
 * Refreshes the axis registry from the upstream source and stores the
 * normalized registry object in KV.
 */
export const refreshAxisRegistry = async (env: Env): Promise<AxisRegistry> => {
	const registry = buildAxisRegistry(
		await fetchCachedJson<AxisRegistryItem[]>(
			UPSTREAM_URLS.axisRegistry,
			KV_CACHE_TTLS.metadata,
		),
	);

	await env.METADATA.put(KV_KEYS.axisRegistry, JSON.stringify(registry));
	return registry;
};

export const fetchPublishedPackages = async (): Promise<PublishedPackages> => {
	const parsed = PublishedPackagesSchema.safeParse(
		await fetchCachedJson<unknown>(
			UPSTREAM_URLS.publishedPackages,
			KV_CACHE_TTLS.metadata,
		),
	);
	if (!parsed.success) {
		throw new HTTPException(502, {
			message: 'Bad Gateway. Invalid publication index.',
		});
	}
	return parsed.data;
};
