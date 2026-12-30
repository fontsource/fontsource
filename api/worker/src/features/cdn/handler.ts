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
import { badGateway, badRequest, notFound } from '../../utils/errors.ts';
import { isPinnedVersion, parseFontTag } from '../font-tag.ts';
import { type ArtifactFile, matchesFile } from '../metadata/packages/files.ts';
import { getPublishedPackages } from '../metadata/store.ts';
import { requireAsset } from './assets.ts';
import {
	getAssetCachePolicy,
	resolveAssets,
	resolveFontTag,
} from './resolve.ts';

const getStoredBinaryObject = (
	c: Context<AppEnv>,
	key: string,
	pinned = true,
) => {
	// A floating release can reuse older bytes. Upload dates only validate
	// pinned files; If-None-Match always takes precedence over dates.
	const etag = c.req.header('If-None-Match');
	const date = pinned && c.req.header('If-Modified-Since');
	if (!etag && !date) {
		return c.env.FONTS.get(key);
	}
	const onlyIf = new Headers();
	if (etag) {
		onlyIf.set('If-None-Match', etag);
	} else if (date) {
		onlyIf.set('If-Modified-Since', date);
	}
	return c.env.FONTS.get(key, { onlyIf });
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

// Only retain the small, immutable mapping after successful resolution.
// Never cache a floating version, response stream, missing file or failed lookup.
const published = new Map<string, ArtifactFile>();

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

	const exact = await resolveFontTag(c, parsedTag);
	const key = getBinaryKey(exact, file);
	const respond = (asset: R2Object | R2ObjectBody) => {
		const response = respondWithObject(
			asset,
			CONTENT_TYPES[contentType],
			getAssetCachePolicy(parsedTag.version),
			`${exact.id}_${exact.version}_${file}`,
		);
		if (!pinnedVersion) {
			response.headers.delete('Last-Modified');
		}
		return response;
	};
	const readPrepared = async (ref: ArtifactFile) => {
		const object = await getStoredBinaryObject(c, ref.key, pinnedVersion);
		if (!object || !matchesFile(ref, object)) {
			throw badGateway(
				'Bad Gateway. Published font file is missing or invalid.',
			);
		}
		return respond(object);
	};
	const cached = published.get(key);
	if (cached) {
		return readPrepared(cached);
	}
	// Historical pinned files remain readable without a catalog or npm lookup.
	if (pinnedVersion) {
		const existing = await getStoredBinaryObject(c, key);
		if (existing) {
			return respond(existing);
		}
	}
	const resolved = await resolveAssets(c, exact);
	await requireAsset(resolved, file);
	if (contentType === 'woff2' && resolved.manifest && resolved.getFiles) {
		const ref = resolved.getFiles().get(`files/${exact.id}-${file}`);
		if (!ref) {
			throw badGateway(
				'Bad Gateway. Published font file is missing or invalid.',
			);
		}
		const response = await readPrepared(ref);
		if (published.size >= 1024) {
			const oldest = published.keys().next();
			if (!oldest.done) {
				published.delete(oldest.value);
			}
		}
		published.set(key, ref);
		return response;
	}
	if (!pinnedVersion) {
		const existing = await getStoredBinaryObject(c, key, false);
		if (existing) {
			return respond(existing);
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
		if (await c.env.FONTS.head(getBinaryKey(exact, sibling))) {
			throw notFound('Not Found. File does not exist.');
		}
	}

	await ensurePackageBuilt(c, resolved, file);
	const built = await getStoredBinaryObject(c, key, pinnedVersion);
	if (!built) {
		throw notFound('Not Found. File does not exist.');
	}
	return respond(built);
};
