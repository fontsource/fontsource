import {
	type CSSAsset,
	determineAxisKey,
	type FontConfig,
	generateCSS,
	generateCSSAssets,
	resolveFontFaces,
} from '@fontsource-utils/core/css';
import type { Context } from 'hono';

import type {
	SourceFontMetadata,
	VariableAxes,
} from '../../../../shared/catalog.ts';
import { buildFontConfig } from '../../../../shared/font-config.ts';
import { UPSTREAM_URLS } from '../../constants.ts';
import type { AppEnv } from '../../env.ts';
import { toHttpDate } from '../../utils/cache.ts';
import { badRequest, notFound } from '../../utils/errors.ts';
import { getAssetCachePolicy, resolveFontRequest } from './handler.ts';

const getPublicFilename = (id: string, filename: string): string => {
	const prefix = `${id}-`;
	return filename.startsWith(prefix) ? filename.slice(prefix.length) : filename;
};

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

/**
 * Generates all CSS assets for a font package (static or variable) and returns
 * the one matching `filename`, or `undefined` if no asset by that name exists.
 */
const findCssAsset = (
	metadata: SourceFontMetadata,
	filename: string,
	resolvedTag: string,
	options: {
		minify: boolean;
		axes?: VariableAxes;
	},
): CSSAsset | undefined => {
	const formats: FontConfig['formats'] = options.axes
		? ['woff2']
		: ['woff2', 'woff'];
	const config = buildFontConfig(metadata, { formats, axes: options.axes });

	// The legacy CDN root serves the primary axis bundle, not the v6 package default.
	const faces = resolveFontFaces(config);
	const rootAxis =
		filename === 'index.css' && config.variable
			? determineAxisKey(config.variable)
			: undefined;
	return generateCSSAssets(
		config.family,
		rootAxis ? faces.filter((face) => face.axisKey === rootAxis) : faces,
		{
			variable: config.variable,
			minify: options.minify,
			// Sources use the formats selected above; only the public URL needs adapting.
			resolver: ({ source }) => {
				const publicFilename = getPublicFilename(metadata.id, source.filename);
				return `${UPSTREAM_URLS.publicCdn}/fonts/${resolvedTag}/${publicFilename}`;
			},
		},
	).find(
		(asset) =>
			asset.filename === filename ||
			(options.axes !== undefined && asset.filename === filename.toLowerCase()),
	);
};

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
	const { tag, metadata, axes, manifest } = await resolveFontRequest(c, rawTag);

	const resolvedTag = tag.isVariable
		? `${tag.id}:vf@${tag.version}`
		: `${tag.id}@${tag.version}`;
	const isMinified = filename.endsWith('.min.css');
	const assetFilename = isMinified ? `${filename.slice(0, -8)}.css` : filename;

	if (manifest) {
		const entrypoint = Object.keys(manifest.entrypoints).find(
			(name) =>
				name === assetFilename ||
				(tag.isVariable && name.toLowerCase() === assetFilename),
		);
		if (!entrypoint) {
			throw notFound('Not Found. File does not exist.');
		}
		const content = generateCSS(
			manifest.family,
			manifest.entrypoints[entrypoint].map((index) => manifest.faces[index]),
			{
				minify: isMinified,
				resolver: ({ source }) =>
					`${UPSTREAM_URLS.publicCdn}/fonts/${resolvedTag}/${getPublicFilename(tag.id, source.filename)}`,
			},
		);
		return createCssResponse(
			content,
			tag.requestedVersion,
			manifest.sourceModified,
		);
	}
	const asset = findCssAsset(metadata, assetFilename, resolvedTag, {
		minify: isMinified,
		axes: tag.isVariable ? axes : undefined,
	});

	if (!asset) {
		throw notFound('Not Found. File does not exist.');
	}

	return createCssResponse(
		asset.content,
		tag.requestedVersion,
		metadata.lastModified,
	);
};
