import type { Context } from 'hono';

import type { AppEnv } from '../../../env.ts';
import { notFound } from '../../../utils/errors.ts';
import { getVersions } from './inventory.ts';

/**
 * Returns `/versions/:id`.
 */
export const getFontVersions = async (
	c: Context<AppEnv>,
	id: string,
): Promise<Response> => {
	const versions = await getVersions(id);
	if (!versions.static.length && !versions.variable?.length) {
		throw notFound('Not Found. Font does not exist.');
	}
	return c.json(versions, 200);
};
