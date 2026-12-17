import {
	determineAxisKey,
	type FontConfig,
	generateCSS,
	planCSSEntrypoints,
	resolveFontFaces,
	type UrlResolver,
} from '@fontsource-utils/core/css';
import type {
	SourceFontMetadata,
	VariableAxes,
} from '@fontsource-utils/registry/legacy-catalog';
import type { Context } from 'hono';

import {
	buildFontConfig,
	legacyVariableSubsets,
} from '../../../../shared/font-config.ts';
import { requirePackageFileList } from '../../../../shared/upstream.ts';
import { UPSTREAM_URLS } from '../../constants.ts';
import type { AppEnv } from '../../env.ts';
import { toHttpDate } from '../../utils/cache.ts';
import { badRequest, notFound } from '../../utils/errors.ts';
import { parseFontTag } from '../font-tag.ts';
import { getAssetCachePolicy, resolveFontRequest } from './resolve.ts';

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
 * Render just the requested stylesheet from legacy package metadata.
 */
const renderLegacyCSS = (
	metadata: SourceFontMetadata,
	filename: string,
	resolvedTag: string,
	options: {
		minify: boolean;
		axes?: VariableAxes;
		files: ReadonlySet<string>;
	},
): string | undefined => {
	const formats: FontConfig['formats'] = options.axes
		? ['woff2']
		: ['woff2', 'woff'];
	const config = buildFontConfig(metadata, { formats, axes: options.axes });

	if (config.variable) {
		config.subsets = legacyVariableSubsets(config.subsets, options.files);
	}
	// In v5 a numeric slice can also be a weight (e.g. Noto Sans JP's 100.css).
	// Keep its original filename, but don't group it as a subset for weight imports.
	const weightImport =
		!config.variable &&
		(filename === 'index.css' ||
			config.weights.some(
				(weight) =>
					filename === `${weight}.css` || filename === `${weight}-italic.css`,
			));
	const faces = resolveFontFaces(config).flatMap((face) => {
		const sources = face.sources.filter((source) =>
			options.files.has(getPublicFilename(metadata.id, source.filename)),
		);
		if (!sources.some((source) => source.format === 'woff2')) {
			return [];
		}
		const sliceIndex =
			weightImport && /^\d+$/.test(face.subset)
				? Number(face.subset)
				: face.sliceIndex;
		return [{ ...face, sources, sliceIndex }];
	});
	if (!faces.length) {
		return;
	}
	const resolver: UrlResolver = ({ source }) =>
		`${UPSTREAM_URLS.publicCdn}/fonts/${resolvedTag}/${getPublicFilename(metadata.id, source.filename)}`;
	const render = { minify: options.minify, resolver };

	// A legacy CDN subset URL includes both styles, unlike the v6 package import.
	if (!config.variable) {
		const subset = faces.filter(
			(face) => !face.sliceIndex && `${face.subset}.css` === filename,
		);
		if (subset.length) {
			return generateCSS(config.family, subset, render);
		}
	}
	// The legacy CDN root uses its primary axis, not the v6 weight-first default.
	const rootAxis =
		config.variable && filename === 'index.css'
			? determineAxisKey(config.variable)
			: undefined;
	const primary = rootAxis && faces.filter((face) => face.axisKey === rootAxis);
	const selected = primary?.length ? primary : faces;
	const entrypoints = planCSSEntrypoints(selected, config.variable);
	const indices = entrypoints[options.axes ? filename.toLowerCase() : filename];
	return (
		indices &&
		generateCSS(
			config.family,
			indices.map((index) => selected[index]),
			render,
		)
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
	const { tag, metadata, axes, manifest } = await resolveFontRequest(
		c,
		parseFontTag(rawTag),
	);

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
	const content = renderLegacyCSS(metadata, assetFilename, resolvedTag, {
		minify: isMinified,
		axes,
		files: await requirePackageFileList(tag.id, tag.version, tag.isVariable),
	});

	if (content === undefined) {
		throw notFound('Not Found. File does not exist.');
	}

	return createCssResponse(
		content,
		tag.requestedVersion,
		metadata.lastModified,
	);
};
