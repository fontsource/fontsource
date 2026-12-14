import type { Context } from 'hono';
import { z } from 'zod';

import {
	fetchCachedJson,
	UPSTREAM_URLS,
	UpstreamNotFoundError,
} from '../../../../../shared/upstream.ts';
import type { AppEnv } from '../../../env.ts';
import { VariableFontDetailSchema } from '../../../schemas/metadata.ts';
import { badGateway, notFound } from '../../../utils/errors.ts';
import { getPublishedPackages, getVariableCatalog } from '../store.ts';

/**
 * Lists the variable metadata index.
 */
export const listVariableFonts = async (
	c: Context<AppEnv>,
): Promise<Response> => c.json(await getVariableCatalog(c), 200);

const LegacyPackage = z.object({
	id: z.string(),
	family: z.string().min(1),
	variable: z.union([z.literal(false), VariableFontDetailSchema.shape.axes]),
});

/**
 * Returns `/variable/:id`.
 */
export const getVariableFont = async (
	c: Context<AppEnv>,
	id: string,
): Promise<Response> => {
	const item = (await getVariableCatalog(c))[id];
	if (item) {
		return c.json(item, 200);
	}
	const version = (await getPublishedPackages(c))[id]?.variable;
	return c.json(await readLegacyVariablePackage(id, version), 200);
};

// Some static community packages overwrote the axes in the combined v5 catalog.
export async function readLegacyVariablePackage(id: string, version?: string) {
	const missing = `Not Found. Variable metadata for ${id} not found.`;
	if (!version || Number.parseInt(version, 10) >= 6) {
		throw notFound(missing);
	}
	const metadata = await fetchCachedJson<unknown>(
		`${UPSTREAM_URLS.jsdelivrNpm}/@fontsource-variable/${id}@${version}/metadata.json`,
		86400,
	).catch((error) => {
		if (error instanceof UpstreamNotFoundError) {
			throw notFound(missing);
		}
		throw badGateway('Bad Gateway. Cannot read variable package metadata.');
	});
	const result = LegacyPackage.safeParse(metadata);
	if (!result.success || result.data.id !== id) {
		throw badGateway('Bad Gateway. Invalid variable package metadata.');
	}
	const { family, variable: axes } = result.data;
	if (!axes || !Object.keys(axes).length) {
		throw notFound(missing);
	}
	return { family, axes };
}
