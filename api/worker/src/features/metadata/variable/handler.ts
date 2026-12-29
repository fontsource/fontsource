import {
	buildVariableIndex,
	variableDetail,
} from '@fontsource-utils/formats/catalog';
import type { Context } from 'hono';

import type { AppEnv } from '../../../env.ts';
import { notFound } from '../../../utils/errors.ts';
import { getCatalog, getPublishedFont } from '../store.ts';

export const listVariableFonts = async (
	c: Context<AppEnv>,
): Promise<Response> => c.json(buildVariableIndex(await getCatalog(c)), 200);

export const getVariableFont = async (
	c: Context<AppEnv>,
	id: string,
): Promise<Response> => {
	const font = await getPublishedFont(c, id);
	const item = font && variableDetail(font);
	if (item) {
		return c.json(item, 200);
	}
	throw notFound(`Not Found. Variable metadata for ${id} not found.`);
};
