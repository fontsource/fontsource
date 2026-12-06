import {
	type CSSAsset,
	determineAxisKey,
	type FontConfig,
	generateCSS,
	generateCSSAssets,
	resolveFontFaces,
	type UrlResolver,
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

	const faces = resolveFontFaces(config);
	const resolver: UrlResolver = ({ source }) =>
		`${UPSTREAM_URLS.publicCdn}/fonts/${resolvedTag}/${getPublicFilename(metadata.id, source.filename)}`;
	const render = { minify: options.minify, resolver };

	// A legacy CDN subset URL includes both styles, unlike the v6 package import.
	if (!config.variable) {
		const subset = faces.filter(
			(face) => !face.sliceIndex && `${face.subset}.css` === filename,
		);
		if (subset.length) {
			return { filename, content: generateCSS(config.family, subset, render) };
		}
	}
	// The legacy CDN root uses its primary axis, not the v6 weight-first default.
	const rootAxis =
		config.variable && filename === 'index.css'
			? determineAxisKey(config.variable)
			: undefined;
	const selected = rootAxis
		? faces.filter((face) => face.axisKey === rootAxis)
		: faces;
	return generateCSSAssets(config.family, selected, {
		variable: config.variable,
		...render,
	}).find(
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
