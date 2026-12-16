import {
	CurrentSnapshotSchema,
	viewIndexKey,
} from '@fontsource-utils/registry/snapshot';
import { Sha256Schema } from '@fontsource-utils/registry/views';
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
		indexed: object.customMetadata?.views === 'indexed',
	};
};

export const getCurrentRevision = async (c: Context<AppEnv>) =>
	(await getCurrentSnapshot(c)).revision;

async function selectedSnapshot(c: Context<AppEnv>, revision?: string) {
	if (!revision) {
		return getCurrentSnapshot(c);
	}
	// Only a completed manifest makes a pinned snapshot readable.
	const manifest = await c.env.REGISTRY.head(
		`snapshots/${revision}/manifest.json`,
	);
	if (!manifest) {
		throw notFound('Not Found. Registry snapshot does not exist.');
	}
	return { revision, indexed: manifest.customMetadata?.views === 'indexed' };
}

async function registryViewKey(
	c: Context<AppEnv>,
	{ revision, indexed }: { revision: string; indexed: boolean },
	path: string,
) {
	if (indexed && path.includes('/')) {
		const index = await c.env.REGISTRY.get(viewIndexKey(revision, path));
		if (!index) {
			throw badGateway('Bad Gateway. Registry view index is missing.');
		}
		const entries = await index
			.json<Record<string, unknown>>()
			.catch(() => null);
		if (!entries || typeof entries !== 'object' || Array.isArray(entries)) {
			throw badGateway('Bad Gateway. Registry view index is invalid.');
		}
		if (!Object.hasOwn(entries, path)) {
			return;
		}
		const digest = Sha256Schema.safeParse(entries[path]);
		if (!digest.success) {
			throw badGateway('Bad Gateway. Registry view index is invalid.');
		}
		return `views/sha256/${digest.data}`;
	}
	// Completed snapshots from before view indexing contain direct objects.
	return `snapshots/${revision}/api/${path}`;
}

export const getRegistryView = async (
	c: Context<AppEnv>,
	path: string,
	notFoundMessage?: string,
): Promise<Response> => {
	const query = RegistryQuerySchema.safeParse(c.req.query());
	if (!query.success) {
		throw badRequest('Bad Request. Invalid registry revision.');
	}
	const snapshot = await selectedSnapshot(c, query.data.revision);
	const key = await registryViewKey(c, snapshot, path);
	const object =
		key && (await c.env.REGISTRY.get(key, { onlyIf: c.req.raw.headers }));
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
	response.headers.set('X-Registry-Revision', snapshot.revision);
	return response;
};

export const readRegistryView = async <T>(
	c: Context<AppEnv>,
	path: string,
	schema: z.ZodType<T>,
	notFoundMessage?: string,
): Promise<T> => {
	const key = await registryViewKey(c, await getCurrentSnapshot(c), path);
	const object = key && (await c.env.REGISTRY.get(key));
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
