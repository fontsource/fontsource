import { CurrentSnapshotSchema } from '@fontsource-utils/registry/snapshot';
import type { Context } from 'hono';
import type { z } from 'zod';

import { CACHE_POLICIES } from '../../constants.ts';
import type { AppEnv } from '../../env.ts';
import { RegistryQuerySchema } from '../../schemas/registry.ts';
import { respondWithObject } from '../../utils/cache.ts';
import { badGateway, badRequest, notFound } from '../../utils/errors.ts';

export const getCurrentSnapshot = async (c: Context<AppEnv>) => {
	const object = await c.env.REGISTRY.get('current.json');
	if (!object) {
		throw badGateway('Bad Gateway. Registry snapshot is unavailable.');
	}

	const current = CurrentSnapshotSchema.safeParse(
		await object.json().catch(() => null),
	);
	if (!current.success) {
		throw badGateway('Bad Gateway. Registry snapshot pointer is invalid.');
	}

	return {
		revision: current.data.registryRevision,
		artifacts: object.customMetadata?.artifacts,
	};
};

export const getCurrentRevision = async (c: Context<AppEnv>) =>
	(await getCurrentSnapshot(c)).revision;

export const getRegistryView = async (
	c: Context<AppEnv>,
	path: string,
	notFoundMessage?: string,
): Promise<Response> => {
	const query = RegistryQuerySchema.safeParse(c.req.query());
	if (!query.success) {
		throw badRequest('Bad Request. Invalid registry revision.');
	}
	const revision = query.data.revision ?? (await getCurrentRevision(c));
	// The archive writes this marker only after all snapshot objects are uploaded.
	if (
		query.data.revision &&
		!(await c.env.REGISTRY.head(`snapshots/${revision}/manifest.json`))
	) {
		throw notFound('Not Found. Registry snapshot does not exist.');
	}
	const object = await c.env.REGISTRY.get(`snapshots/${revision}/api/${path}`, {
		onlyIf: c.req.raw.headers,
	});
	if (!object) {
		if (notFoundMessage) {
			throw notFound(notFoundMessage);
		}
		throw badGateway('Bad Gateway. Registry snapshot is incomplete.');
	}

	const response = respondWithObject(
		object,
		'application/json; charset=utf-8',
		CACHE_POLICIES.metadata,
	);
	response.headers.set('X-Registry-Revision', revision);
	return response;
};

export const readRegistryView = async <T>(
	c: Context<AppEnv>,
	path: string,
	schema: z.ZodType<T>,
	notFoundMessage?: string,
): Promise<T> => {
	const revision = await getCurrentRevision(c);
	const object = await c.env.REGISTRY.get(`snapshots/${revision}/api/${path}`);
	if (!object) {
		if (notFoundMessage) {
			throw notFound(notFoundMessage);
		}
		throw badGateway('Bad Gateway. Registry snapshot is incomplete.');
	}

	const parsed = schema.safeParse(await object.json());
	if (!parsed.success) {
		throw badGateway('Bad Gateway. Registry snapshot view is invalid.');
	}

	return parsed.data;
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
