import type { VariableAxes } from '@fontsource-utils/formats/catalog';
import type { PackageOutputManifest } from '@fontsource-utils/formats/package-output';
import type { Context } from 'hono';

import type { LegacyFontMetadata } from '../../../../shared/legacy/metadata.ts';
import { CACHE_POLICIES } from '../../constants.ts';
import type { AppEnv } from '../../env.ts';
import { notFound } from '../../utils/errors.ts';
import {
	isPinnedVersion,
	type ParsedFontTag,
	resolveVersionTag,
} from '../font-tag.ts';
import type { ArtifactFile } from '../metadata/packages/files.ts';
import { fetchPackageAssets } from '../metadata/packages/output.ts';
import { getPublishedPackages } from '../metadata/store.ts';
import { getPublishedVersions } from '../metadata/versions/inventory.ts';
import { readLegacyMetadata } from './legacy.ts';

interface ResolvedAssetTag extends Omit<ParsedFontTag, 'version'> {
	/** The version string as originally requested (e.g. "latest", "1", "1.2"). */
	requestedVersion: string;
	/** The resolved exact semver string that was looked up in R2 (e.g. "1.2.3"). */
	version: string;
}

export type ResolvedFontRequest = { tag: ResolvedAssetTag } & (
	| {
			manifest: PackageOutputManifest;
			getFiles?: () => Map<string, ArtifactFile>;
			metadata?: never;
			axes?: never;
	  }
	| { manifest?: never; metadata: LegacyFontMetadata; axes?: VariableAxes }
);

export const getAssetCachePolicy = (requestedVersion: string) =>
	isPinnedVersion(requestedVersion)
		? CACHE_POLICIES.immutable
		: CACHE_POLICIES.floating;

/**
 * Resolves a public CDN request to the exact package version that should serve
 * it, loading variable-axis metadata when present.
 */
export const resolveFontTag = async (
	c: Context<AppEnv>,
	parsedTag: ParsedFontTag,
): Promise<ResolvedAssetTag> => {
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
	return { ...parsedTag, requestedVersion: parsedTag.version, version };
};

export async function resolveFontRequest(
	c: Context<AppEnv>,
	parsedTag: ParsedFontTag,
) {
	return resolveAssets(c, await resolveFontTag(c, parsedTag));
}

export async function resolveAssets(
	c: Context<AppEnv>,
	tag: ResolvedAssetTag,
): Promise<ResolvedFontRequest> {
	const assets = await fetchPackageAssets(
		c.env.FONTS,
		tag.id,
		tag.version,
		tag.isVariable,
	);
	if (assets) {
		return { tag, manifest: assets.output.manifest, getFiles: assets.getFiles };
	}
	return { tag, ...(await readLegacyMetadata(c.env, tag)) };
}
