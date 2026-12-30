import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';

import { getBinaryKey, getDownloadKey } from '../../../../shared/storage.ts';
import { CACHE_POLICIES, CONTENT_TYPES } from '../../constants.ts';
import {
	ensurePackageBuilt,
	startDownloadBuild,
} from '../../container/client.ts';
import type { AppEnv } from '../../env.ts';
import { respondWithObject } from '../../utils/cache.ts';
import { badRequest, notFound } from '../../utils/errors.ts';
import { isPinnedVersion, parseFontTag } from '../font-tag.ts';
import { getPublishedPackages } from '../metadata/store.ts';
import { requireAsset } from './assets.ts';
import { getAssetCachePolicy, resolveFontRequest } from './resolve.ts';

const getStoredBinaryObject = (c: Context<AppEnv>, key: string) => {
	const headers = c.req.raw.headers;
	const conditional =
		headers.has('If-None-Match') || headers.has('If-Modified-Since');
	return c.env.FONTS.get(key, conditional ? { onlyIf: headers } : undefined);
};

const getExtension = (
	filename: string,
): keyof typeof CONTENT_TYPES | undefined => {
	const extension = filename.split('.').pop();

	if (!extension) {
		return undefined;
	}

	return extension in CONTENT_TYPES
		? (extension as keyof typeof CONTENT_TYPES)
		: undefined;
};

export const getDownloadAsset = async (
	c: Context<AppEnv>,
	id: string,
	selection?: { static?: string; variable?: string },
): Promise<Response> => {
	const pinned = Boolean(selection?.static || selection?.variable);
	const versions = pinned ? selection : (await getPublishedPackages(c))[id];
	const staticVersion = versions?.static;
	const variableVersion = versions?.variable;
	if (!staticVersion && !variableVersion) {
		throw notFound(
			'Unable to resolve download: no published versions available',
		);
	}
	// Equal sibling versions used to collide with the static-only ZIP.
	const downloadKey = getDownloadKey(id, staticVersion, variableVersion, true);
	const readDownload = () => getStoredBinaryObject(c, downloadKey);
	const respond = (asset: R2Object | R2ObjectBody) =>
		respondWithObject(
			asset,
			CONTENT_TYPES.zip,
			{
				...CACHE_POLICIES.floating,
				'Cache-Control': 'public, no-cache',
			},
			`${id}.zip`,
		);

	const existing = await readDownload();
	if (existing) {
		return respond(existing);
	}

	if (pinned) {
		// Cached exact pairs remain readable. Only the promoted pair may start a new build.
		const current = (await getPublishedPackages(c))[id];
		if (
			!current ||
			current.static !== staticVersion ||
			current.variable !== variableVersion
		) {
			throw notFound('Not Found. Download selection is not available.');
		}
	}
	const build = await startDownloadBuild(c, {
		pinned: true,
		mode: 'download',
		staticVersion,
		variableVersion,
		id,
	});
	if (build.state === 'building') {
		return Response.json(
			{
				state: 'building',
				version: staticVersion ?? variableVersion,
			},
			{
				status: 202,
				headers: {
					...CACHE_POLICIES.noStore,
					'Retry-After': '3',
				},
			},
		);
	}

	const built = await readDownload();
	if (!built) {
		throw new HTTPException(502, {
			message: `Bad Gateway. Artifact build completed without persisting "${downloadKey}".`,
		});
	}

	return respond(built);
};

/**
 * Serves public binary assets from R2, building the exact version on demand if
 * the requested file has not been warmed yet.
 */
export const getBinaryAsset = async (
	c: Context<AppEnv>,
	tag: string,
	file: string,
): Promise<Response> => {
	const contentType = getExtension(file);

	if (!contentType || contentType === 'css' || contentType === 'json') {
		throw badRequest('Bad Request. Invalid file extension.');
	}

	const parsedTag = parseFontTag(tag);
	const pinnedVersion = isPinnedVersion(parsedTag.version);

	const readBinary = (version: string) =>
		getStoredBinaryObject(c, getBinaryKey({ ...parsedTag, version }, file));
	const respond = (asset: R2Object | R2ObjectBody, version: string) =>
		respondWithObject(
			asset,
			CONTENT_TYPES[contentType],
			getAssetCachePolicy(parsedTag.version),
			`${parsedTag.id}_${version}_${file}`,
		);

	// Pinned cache hits need no catalog or manifest lookup.
	if (pinnedVersion) {
		const existing = await readBinary(parsedTag.version);
		if (existing) {
			return respond(existing, parsedTag.version);
		}
	}

	// Resolve floating versions and validate cache misses before starting a build.
	const resolved = await resolveFontRequest(c, parsedTag);
	await requireAsset(resolved, file);
	const { version } = resolved.tag;
	if (!pinnedVersion) {
		// Pinned requests already checked this key before resolving metadata.
		const existing = await readBinary(version);
		if (existing) {
			return respond(existing, version);
		}
	}

	// A static WOFF2 decodes to exactly one desktop format. Rebuilding the
	// same immutable package cannot produce the other extension.
	if (
		!parsedTag.isVariable &&
		(contentType === 'ttf' || contentType === 'otf')
	) {
		const sibling = file.replace(
			/\.(ttf|otf)$/,
			contentType === 'ttf' ? '.otf' : '.ttf',
		);
		if (
			await c.env.FONTS.head(getBinaryKey({ ...parsedTag, version }, sibling))
		) {
			throw notFound('Not Found. File does not exist.');
		}
	}

	await ensurePackageBuilt(c, resolved, file);
	const built = await readBinary(version);
	if (!built) {
		throw notFound('Not Found. File does not exist.');
	}
	return respond(built, version);
};
