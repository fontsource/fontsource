import {
	publicFamily,
	RegistryFamilyDetailSchema,
	StoredSubsetSchema,
} from '@fontsource-utils/formats/views';
import type { Context } from 'hono';

import { CACHE_POLICIES } from '../../constants.ts';
import type { AppEnv } from '../../env.ts';
import { RegistryQuerySchema } from '../../schemas/registry.ts';
import { respondWithObject } from '../../utils/cache.ts';
import {
	badGateway,
	badRequest,
	GatewayError,
	notFound,
} from '../../utils/errors.ts';
import { loadRegistryView } from './views.ts';

// Compatibility routes and the list handler do not validate path parameters.
function registryQuery(c: Context<AppEnv>) {
	const query = RegistryQuerySchema.safeParse(c.req.query());
	if (!query.success) {
		throw badRequest('Bad Request. Invalid registry revision.');
	}
	return query.data;
}

export async function getRegistryView(
	c: Context<AppEnv>,
	path: string,
	notFoundMessage?: string,
	selection: 'current' | { revision?: string } = registryQuery(c),
) {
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
		revision: selection === 'current' ? undefined : selection.revision,
		requireIndexedObject: selection === 'current',
		onlyIf,
		notFoundMessage,
	});
	const response = respondWithObject(
		object,
		'application/json; charset=utf-8',
		CACHE_POLICIES.metadata,
	);
	if (selection !== 'current') {
		response.headers.set('X-Registry-Revision', revision);
	}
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
}

function publicError(error: unknown): never {
	if (error instanceof GatewayError) {
		throw badGateway('Bad Gateway. Metadata unavailable.');
	}
	throw error;
}

export function getPublicView(
	c: Context<AppEnv>,
	path: string,
	notFoundMessage?: string,
) {
	return getRegistryView(c, path, notFoundMessage, 'current').catch(
		publicError,
	);
}

export async function getPublicFamily(c: Context<AppEnv>, id: string) {
	const { object } = await loadRegistryView(
		c.env.REGISTRY,
		`families/${id}.json`,
		{
			notFoundMessage: 'Not Found. Family not found.',
			requireIndexedObject: true,
		},
	).catch(publicError);
	// Project the stored build record. Hono computes the ETag from the public bytes.
	if ('body' in object) {
		const family = await object
			.json()
			.then((value) => RegistryFamilyDetailSchema.parse(value))
			.then(publicFamily)
			.catch(() => null);
		if (family?.id === id) {
			return c.json(family, 200, CACHE_POLICIES.metadata);
		}
	}
	throw badGateway('Bad Gateway. Metadata unavailable.');
}

export const getSource = async (
	c: Context<AppEnv>,
	sha256: string,
	attachment = false,
): Promise<Response> => {
	const object = await c.env.REGISTRY.get(`sources/sha256/${sha256}`, {
		onlyIf: c.req.raw.headers,
	});
	if (!object) {
		throw notFound('Not Found. Source does not exist.');
	}

	const contentType = object.httpMetadata?.contentType;
	if (contentType !== 'font/ttf' && contentType !== 'font/otf') {
		throw badGateway('Bad Gateway. Source metadata is invalid.');
	}

	const format = contentType === 'font/ttf' ? 'ttf' : 'otf';
	return respondWithObject(
		object,
		contentType,
		CACHE_POLICIES.immutable,
		attachment ? `${sha256}.${format}` : undefined,
	);
};

export const getSourcePreview = async (
	c: Context<AppEnv>,
	sha256: string,
	file: string,
): Promise<Response> => {
	const object = await c.env.REGISTRY.get(
		`sources/sha256/${sha256}/preview-${file}`,
		{ onlyIf: c.req.raw.headers },
	);
	if (!object) {
		throw notFound('Not Found. Source preview does not exist.');
	}
	if (object.httpMetadata?.contentType !== 'font/woff2') {
		throw badGateway('Bad Gateway. Source preview metadata is invalid.');
	}
	return respondWithObject(object, 'font/woff2', CACHE_POLICIES.immutable);
};
