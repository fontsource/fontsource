import type {
	SourceFontMetadata,
	VariableAxes,
} from '@fontsource-utils/registry/legacy-catalog';
import type { PackageOutputManifest } from '@fontsource-utils/registry/package-output';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';

import {
	findFontPackageEntry,
	resolveFontPackageManifest,
} from '../../../../shared/font-package-manifest.ts';
import { getBinaryKey, getDownloadKey } from '../../../../shared/storage.ts';
import {
	fetchPackageFileList,
	fetchPackageOutput,
	isPackageVersionPublished,
	requirePackageFileList,
	UpstreamNotFoundError,
} from '../../../../shared/upstream.ts';
import { CACHE_POLICIES, CONTENT_TYPES } from '../../constants.ts';
import {
	ensurePackageBuilt,
	startDownloadBuild,
} from '../../container/client.ts';
import type { AppEnv } from '../../env.ts';
import { respondWithObject } from '../../utils/cache.ts';
import { badGateway, badRequest, notFound } from '../../utils/errors.ts';
import {
	isPinnedVersion,
	type ParsedFontTag,
	parseFontTag,
	resolveVersionTag,
} from '../font-tag.ts';
import {
	getFontById,
	getPublishedPackages,
	getPublishedVersions,
} from '../metadata/store.ts';
import { readLegacyVariablePackage } from '../metadata/variable/handler.ts';

interface ResolvedAssetTag extends Omit<ParsedFontTag, 'version'> {
	/** The version string as originally requested (e.g. "latest", "1", "1.2"). */
	requestedVersion: string;
	/** The resolved exact semver string that was looked up in R2 (e.g. "1.2.3"). */
	version: string;
}

export type ResolvedFontRequest = { tag: ResolvedAssetTag } & (
	| { manifest: PackageOutputManifest; metadata?: never; axes?: never }
	| { manifest?: never; metadata: SourceFontMetadata; axes?: VariableAxes }
);

export const getAssetCachePolicy = (requestedVersion: string) =>
	isPinnedVersion(requestedVersion)
		? CACHE_POLICIES.immutable
		: CACHE_POLICIES.floating;

/**
 * Resolves a public CDN request to the exact package version that should serve
 * it, loading variable-axis metadata when present.
 *
 * Accepts either a raw tag string (which will be parsed) or a pre-parsed
 * {@link ParsedFontTag} to avoid redundant parsing when the caller already
 * owns one.
 */
export const resolveFontRequest = async (
	c: Context<AppEnv>,
	rawTag: string | ParsedFontTag,
): Promise<ResolvedFontRequest> => {
	const parsedTag = typeof rawTag === 'string' ? parseFontTag(rawTag) : rawTag;
	let version = parsedTag.version;
	if (!isPinnedVersion(version)) {
		// v5 ranges predate the promotion index. Never discover a new major from npm inventory.
		if (/^5(?:\.\d+)?$/.test(version)) {
			version = resolveVersionTag(
				version,
				await getPublishedVersions(parsedTag.id, parsedTag.isVariable),
			);
		} else {
			const promoted = (await getPublishedPackages(c))[parsedTag.id]?.[
				parsedTag.isVariable ? 'variable' : 'static'
			];
			if (!promoted) {
				throw notFound('Not Found. Font does not exist.');
			}
			version = resolveVersionTag(version, [promoted]);
		}
	}
	const tag = { ...parsedTag, requestedVersion: parsedTag.version, version };
	// Older packages predate manifests and retain their legacy catalog behavior.
	if (Number(version.split('.')[0]) >= 6) {
		return {
			tag,
			manifest: await fetchPackageOutput(tag.id, version, tag.isVariable),
		};
	}
	const metadata = await getFontById(c, tag.id);
	if (!metadata) {
		throw notFound('Not Found. Font does not exist.');
	}
	const axes = tag.isVariable
		? metadata.variable ||
			(await readLegacyVariablePackage(tag.id, version)).axes
		: undefined;
	return { tag, metadata, axes };
};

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

const ensurePublishedPinnedAsset = async (
	resolved: ResolvedFontRequest,
	file: string,
	sourceFilename: string,
): Promise<void> => {
	try {
		const publishedFiles = await fetchPackageFileList(
			resolved.tag.id,
			resolved.tag.version,
			resolved.tag.isVariable,
		);

		if (!publishedFiles.has(sourceFilename)) {
			throw notFound(
				`Requested file ${file} not found for ${resolved.tag.id}@${resolved.tag.version}`,
			);
		}
	} catch (error) {
		if (
			error instanceof UpstreamNotFoundError &&
			!(await isPackageVersionPublished(
				resolved.tag.id,
				resolved.tag.version,
				resolved.tag.isVariable,
			))
		) {
			throw notFound(`Unable to resolve version "${resolved.tag.version}"`);
		}

		if (error instanceof HTTPException && error.status === 404) {
			throw error;
		}

		console.warn(
			`[cdn] published-file preflight skipped for ${resolved.tag.id}${resolved.tag.isVariable ? ':vf' : ''}@${resolved.tag.version}/${file}`,
			error,
		);
	}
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
		throw badGateway(
			`Bad Gateway. Artifact build completed without persisting "${downloadKey}".`,
		);
	}

	return respond(built);
};

/**
 * Serves public binary assets from R2, building the exact version on demand if
 * the requested file has not been warmed yet.
 */
const findManifestSource = (
	manifest: PackageOutputManifest,
	tag: ParsedFontTag,
	file: string,
): string | undefined => {
	const sources = manifest.faces.flatMap((face) => face.sources);
	const filename = `${tag.id}-${file}`;
	if (sources.some((source) => source.filename === filename)) {
		return file;
	}
	// Desktop downloads are decoded from the actual static WOFF2; the builder selects TTF or OTF.
	if (!tag.isVariable && (file.endsWith('.ttf') || file.endsWith('.otf'))) {
		const woff2 = `${file.slice(0, -4)}.woff2`;
		if (
			sources.some(
				(source) =>
					source.format === 'woff2' && source.filename === `${tag.id}-${woff2}`,
			)
		) {
			return woff2;
		}
	}
	return undefined;
};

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
	const sourceFilename = resolved.manifest
		? findManifestSource(resolved.manifest, resolved.tag, file)
		: findFontPackageEntry(
				resolveFontPackageManifest(resolved.metadata, resolved.axes),
				{ file, isVariable: resolved.tag.isVariable },
			)?.sourceFilename;
	if (!sourceFilename) {
		// The static catalog cannot describe a variable-only fallback. Verify
		// its exact name against the package before starting a cold build.
		if (
			resolved.manifest ||
			!parsedTag.isVariable ||
			!file.startsWith('fallback-') ||
			!file.endsWith('.woff2') ||
			!(
				await requirePackageFileList(parsedTag.id, resolved.tag.version, true)
			).has(file)
		) {
			throw notFound('Not Found. File does not exist.');
		}
	} else if (pinnedVersion && !resolved.manifest) {
		await ensurePublishedPinnedAsset(resolved, file, sourceFilename);
	}

	const { version } = resolved.tag;
	if (!pinnedVersion) {
		// Pinned requests already checked this key before resolving metadata.
		const existing = await readBinary(version);
		if (existing) {
			return respond(existing, version);
		}
	}

	await ensurePackageBuilt(c, resolved, file);
	const built = await readBinary(version);
	if (!built) {
		throw notFound('Not Found. File does not exist.');
	}
	return respond(built, version);
};
