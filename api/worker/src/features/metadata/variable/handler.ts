import type { Context } from 'hono';

import type { AppEnv } from '../../../env.ts';
import { getPublishedPackages, getVariableCatalog } from '../store.ts';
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
	const item = (await getVariableCatalog(c))[id];
	if (item) {
		return c.json(item, 200);
	}
	const version = (await getPublishedPackages(c))[id]?.variable;
	return c.json(await readLegacyVariablePackage(id, version), 200);
};
