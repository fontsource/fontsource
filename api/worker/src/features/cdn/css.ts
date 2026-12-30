import { generateCSS } from '@fontsource-utils/core/css';
import type { PackageOutputManifest } from '@fontsource-utils/formats/package-output';
import type { Context } from 'hono';

import { fontFileUrl } from '../../../../shared/font-files.ts';
import { legacyCssFaces } from '../../../../shared/legacy/css.ts';
import { requirePackageFileList } from '../../../../shared/upstream.ts';
import type { AppEnv } from '../../env.ts';
import { toHttpDate } from '../../utils/cache.ts';
import { badRequest, notFound } from '../../utils/errors.ts';
import { parseFontTag } from '../font-tag.ts';
import { getAssetCachePolicy, resolveFontRequest } from './resolve.ts';

const createCssResponse = (
	content: string,
	requestedVersion: string,
	lastModifiedValue: Date | string | undefined,
): Response => {
	const lastModified = toHttpDate(lastModifiedValue);

	return new Response(content, {
		status: 200,
		headers: {
			...getAssetCachePolicy(requestedVersion),
			'Content-Type': 'text/css; charset=utf-8',
			...(lastModified ? { 'Last-Modified': lastModified } : {}),
		},
	});
};

function manifestFaces(
	manifest: PackageOutputManifest,
	filename: string,
	variable: boolean,
) {
	const entrypoint = Object.keys(manifest.entrypoints).find(
		(name) =>
			name === filename || (variable && name.toLowerCase() === filename),
	);
	return entrypoint
		? manifest.entrypoints[entrypoint].map((index) => manifest.faces[index])
		: undefined;
}
/**
 * Builds one CSS response for the public CDN route.
 */
export const getCssFile = async (
	c: Context<AppEnv>,
	rawTag: string,
	filename: string,
): Promise<Response> => {
	if (!filename.endsWith('.css')) {
		throw badRequest('Bad Request. Invalid file extension.');
	}
	const { tag, metadata, axes, manifest } = await resolveFontRequest(
		c,
		parseFontTag(rawTag),
	);

	const isMinified = filename.endsWith('.min.css');
	const assetFilename = isMinified ? `${filename.slice(0, -8)}.css` : filename;

	const faces = manifest
		? manifestFaces(manifest, assetFilename, tag.isVariable)
		: legacyCssFaces(metadata, assetFilename, {
				axes,
				files: await requirePackageFileList(
					tag.id,
					tag.version,
					tag.isVariable,
				),
			});
	if (!faces) {
		throw notFound('Not Found. File does not exist.');
	}
	const content = generateCSS((manifest ?? metadata).family, faces, {
		minify: isMinified,
		resolver: ({ source }) =>
			fontFileUrl(tag.id, tag.version, source.filename, tag.isVariable),
	});
	return createCssResponse(
		content,
		tag.requestedVersion,
		manifest ? manifest.sourceModified : metadata.lastModified,
	);
};
