import type { Context } from 'hono';

import { requirePackageFileList } from '../../../../../shared/upstream.ts';
import type { AppEnv } from '../../../env.ts';
import {
	FontFilterQuerySchema,
	FontlistQuerySchema,
} from '../../../schemas/metadata.ts';
import { toHttpDate } from '../../../utils/cache.ts';
import { badRequest, notFound } from '../../../utils/errors.ts';
import { sortPublishedVersionsDesc } from '../../font-tag.ts';
import { buildFontDetail, filterFontIndex } from '../catalog-views.ts';
import {
	getFontById,
	getFontIndex,
	getFontlist,
	getPublishedFont,
	getPublishedVersions,
} from '../store.ts';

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
	return c.json(await getFontlist(c, keys.data[0] ?? 'type'), 200);
};

/**
 * Lists fonts from the catalog filtering endpoint.
 */
export const listFonts = async (c: Context<AppEnv>): Promise<Response> => {
	const queries = c.req.queries();
	if (!allowedFilters.safeParse(Object.keys(queries)).success) {
		throw badRequest('Bad Request. Invalid query parameter.');
	}

	let index = await getFontIndex(c);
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
	const legacy = await getFontById(c, id);
	// A v6 static release does not supply URLs for a legacy variable sibling.
	const version =
		legacy &&
		sortPublishedVersionsDesc(await getPublishedVersions(id, false)).find(
			(value) => /^5\.\d+\.\d+$/.test(value),
		);
	const published = version
		? {
				version,
				files: await requirePackageFileList(id, version),
			}
		: undefined;

	return c.json(
		buildFontDetail(font, legacy, published),
		200,
		lastModified ? { 'Last-Modified': lastModified } : {},
	);
};
