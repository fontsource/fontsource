import type { Context } from 'hono';

import { CACHE_POLICIES } from '../../constants.ts';
import type { AppEnv } from '../../env.ts';
import { RegistryQuerySchema } from '../../schemas/registry.ts';
import { respondWithObject } from '../../utils/cache.ts';
import { badGateway, badRequest, notFound } from '../../utils/errors.ts';
import { loadRegistryView } from './views.ts';

export const getRegistryView = async (
	c: Context<AppEnv>,
	path: string,
	notFoundMessage?: string,
): Promise<Response> => {
	const query = RegistryQuerySchema.safeParse(c.req.query());
	if (!query.success) {
		throw badRequest('Bad Request. Invalid registry revision.');
	}
	const { object, revision } = await loadRegistryView(c.env.REGISTRY, path, {
		revision: query.data.revision,
		onlyIf: c.req.raw.headers,
		notFoundMessage,
	});
	const response = respondWithObject(
		object,
		'application/json; charset=utf-8',
		CACHE_POLICIES.metadata,
	);
	response.headers.set('X-Registry-Revision', revision);
	return response;
};

export const getRegistrySource = async (
	c: Context<AppEnv>,
	sha256: string,
): Promise<Response> => {
	const object = await c.env.REGISTRY.get(`sources/sha256/${sha256}`, {
		onlyIf: c.req.raw.headers,
	});
	if (!object) {
		throw notFound('Not Found. Registry source does not exist.');
	}

	const contentType = object.httpMetadata?.contentType;
	if (contentType !== 'font/ttf' && contentType !== 'font/otf') {
		throw badGateway('Bad Gateway. Registry source metadata is invalid.');
	}

	return respondWithObject(object, contentType, CACHE_POLICIES.immutable);
};

export const getRegistrySourcePreview = async (
	c: Context<AppEnv>,
	sha256: string,
	file: string,
): Promise<Response> => {
	const object = await c.env.REGISTRY.get(
		`sources/sha256/${sha256}/preview-${file}`,
		{ onlyIf: c.req.raw.headers },
	);
	if (!object) {
		throw notFound('Not Found. Registry source preview does not exist.');
	}
	if (object.httpMetadata?.contentType !== 'font/woff2') {
		throw badGateway(
			'Bad Gateway. Registry source preview metadata is invalid.',
		);
	}
	return respondWithObject(object, 'font/woff2', CACHE_POLICIES.immutable);
};
