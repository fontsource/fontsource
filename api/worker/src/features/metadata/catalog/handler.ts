import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';

import type { AppEnv } from '../../../env.ts';
import {
	FontFilterQuerySchema,
	FontlistQuerySchema,
} from '../../../schemas/metadata.ts';
import { toHttpDate } from '../../../utils/cache.ts';
import { badGateway, badRequest, notFound } from '../../../utils/errors.ts';
import { fetchPackageOutput } from '../packages/output.ts';
import { getCatalog, getPublishedFont } from '../store.ts';
import {
	buildFontDetail,
	buildFontIndex,
	buildFontlist,
	filterFontIndex,
} from './views.ts';

const projectionKeys = FontlistQuerySchema.keyof().array();
const filterKeys = FontFilterQuerySchema.keyof();
const allowedFilters = filterKeys.array();

/**
 * Lists one projected field from the catalog via `/fontlist`.
 *
 * The old metadata API only accepted one query key at a time, so this keeps
 * that response contract intact.
 */
export const listFontValues = async (c: Context<AppEnv>): Promise<Response> => {
	const queries = c.req.queries();
	const keys = projectionKeys.safeParse(Object.keys(queries));
	if (!keys.success) {
		throw badRequest('Bad Request. Invalid query parameter.');
	}
	if (Object.values(queries).flat().length > 1) {
		throw badRequest('Bad Request. You can only use one query parameter.');
	}
	return c.json(buildFontlist(await getCatalog(c), keys.data[0]), 200);
};

/**
 * Lists fonts from the catalog filtering endpoint.
 */
export const listFonts = async (c: Context<AppEnv>): Promise<Response> => {
	const queries = c.req.queries();
	if (!allowedFilters.safeParse(Object.keys(queries)).success) {
		throw badRequest('Bad Request. Invalid query parameter.');
	}

	let index = buildFontIndex(await getCatalog(c));
	for (const key of filterKeys.options) {
		for (const value of queries[key] ?? []) {
			index = filterFontIndex(index, key, value);
		}
	}

	return c.json(index, 200);
};

/**
 * Returns `/fonts/:id`, enriched with public CDN URLs.
 */
export const getFont = async (
	c: Context<AppEnv>,
	id: string,
): Promise<Response> => {
	const font = await getPublishedFont(c, id);
	if (!font) {
		throw notFound('Not Found. Font does not exist.');
	}

	const lastModified = toHttpDate(font.lastModified);
	const manifest = await fetchPackageOutput(
		c,
		id,
		font.packages.static,
		false,
	).catch((error: unknown) => {
		// A missing descriptor for a confirmed promotion is not an unknown family.
		if (error instanceof HTTPException && error.status === 404) {
			throw badGateway('Bad Gateway. Package output manifest is unavailable.');
		}
		throw error;
	});
	return c.json(
		buildFontDetail(font, manifest),
		200,
		lastModified ? { 'Last-Modified': lastModified } : {},
	);
};
