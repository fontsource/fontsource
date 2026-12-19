import type { Context } from 'hono';

import type { AppEnv } from '../../../env.ts';
import { notFound } from '../../../utils/errors.ts';
import { getVariableCatalog, readPublication } from '../store.ts';
import { readLegacyVariablePackage } from './legacy.ts';

/**
 * Lists the variable metadata index.
 */
export const listVariableFonts = async (
	c: Context<AppEnv>,
): Promise<Response> => c.json(await getVariableCatalog(c), 200);

/**
 * Returns `/variable/:id`.
 */
export const getVariableFont = async (
	c: Context<AppEnv>,
	id: string,
): Promise<Response> => {
	const selection = await readPublication(c.env);
	const item = (await getVariableCatalog(c, selection))[id];
	if (item) {
		return c.json(item, 200);
	}
	// Before the first CI projection, nine community families lack axes.
	if (!selection.catalog) {
		return c.json(
			await readLegacyVariablePackage(id, selection.packages[id]?.variable),
			200,
		);
	}
	throw notFound(`Not Found. Variable metadata for ${id} not found.`);
};
