import type {
	SourceFontMetadata,
	VariableAxes,
} from '@fontsource-utils/registry/legacy-catalog';
import type { PackageOutputManifest } from '@fontsource-utils/registry/package-output';
import type { Context } from 'hono';

import { fetchPackageOutput } from '../../../../shared/upstream.ts';
import { CACHE_POLICIES } from '../../constants.ts';
import type { AppEnv } from '../../env.ts';
import { notFound } from '../../utils/errors.ts';
import {
	isPinnedVersion,
	type ParsedFontTag,
	resolveVersionTag,
} from '../font-tag.ts';
import {
	getFontById,
	getPublishedPackages,
	getPublishedVersions,
} from '../metadata/store.ts';
import { readLegacyVariablePackage } from '../metadata/variable/legacy.ts';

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
 */
export const resolveFontRequest = async (
	c: Context<AppEnv>,
	parsedTag: ParsedFontTag,
): Promise<ResolvedFontRequest> => {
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
