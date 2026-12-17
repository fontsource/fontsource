import { StoredSubsetSchema } from '@fontsource-utils/registry/views';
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
	const subset = path.startsWith('subsets/');
	let onlyIf = c.req.raw.headers;
	if (subset) {
		// Old hex responses for the same immutable R2 object must never yield a 304.
		const tags = onlyIf.get('If-None-Match');
		onlyIf = new Headers();
		if (tags === '*') {
			onlyIf.set('If-None-Match', '*');
		} else if (tags) {
			for (const match of tags.matchAll(
				/(?:^|,)\s*(?:W\/)?"css-([\da-fA-F-]+)"\s*(?=,|$)/g,
			)) {
				onlyIf.append('If-None-Match', `"${match[1]}"`);
			}
		}
	}
	const { object, revision } = await loadRegistryView(c.env.REGISTRY, path, {
		revision: query.data.revision,
		onlyIf,
		notFoundMessage,
	});
	const response = respondWithObject(
		object,
		'application/json; charset=utf-8',
		CACHE_POLICIES.metadata,
	);
	response.headers.set('X-Registry-Revision', revision);
	if (subset) {
		response.headers.set('ETag', `"css-${object.etag}"`);
		if ('body' in object && object.customMetadata?.coverage !== 'css') {
			const data = await response
				.json()
				.then((value) => StoredSubsetSchema.parse(value))
				.catch(() => null);
			if (!data) {
				throw badGateway('Bad Gateway. Invalid registry subset.');
			}
			return Response.json(data, { headers: response.headers });
		}
	}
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
