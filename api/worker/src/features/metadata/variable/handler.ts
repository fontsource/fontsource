import { packageAxes } from '@fontsource-utils/registry/published-packages';
import type { Context } from 'hono';

import axisRegistry from '../../../../../../registry/data/axes.json';
import { fetchPackageOutput } from '../../../../../shared/upstream.ts';
import type { AppEnv } from '../../../env.ts';
import { badGateway } from '../../../utils/errors.ts';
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
	const version = (await getPublishedPackages(c))[id]?.variable;
	const manifest = await fetchPackageOutput(id, version, true);
	if (!manifest) {
		const item = (await getVariableCatalog(c))[id];
		return c.json(item ?? (await readLegacyVariablePackage(id, version)), 200);
	}

	const axes = packageAxes(manifest, axisRegistry);
	if (!Object.keys(axes).length) {
		throw badGateway('Bad Gateway. Variable package has no axes.');
	}
	return c.json({ family: manifest.family, axes }, 200);
};
