import { UnicodeSet } from '@ayuhito/unicode-set';
import type { FontRef } from '@glypht/core';

import type { FontContext } from './context';
import { type CSSOptions, renderCSSAssets } from './css/assets';
import { planBuildEntrypoints } from './css/planner';
import { inspectFontAxes } from './inspection/axes';
import { normalizeFontBuffer } from './normalize';
import { exportSubsets, planCharacters } from './subsets';
import { extractFontStyle, inspectSource } from './targets';
import type {
	FontAsset,
	FontBuildCharacters,
	FontBuildConfig,
	FontBuildResult,
	FontFace,
	FontSource,
} from './types';
import { generateFontFilename } from './utils/filename';
import { formatAxisValue } from './utils/style';
import { normalizeKebabCase } from './utils/text';
import { getFaceStretch, getFaceStyle } from './utils/variable';

export { UnicodeSet };

const buffersEqual = (left: Uint8Array, right: Uint8Array): boolean => {
	if (left.byteLength !== right.byteLength) {
		return false;
	}
	return left.every((value, index) => value === right[index]);
};

function registerFontAsset(
	assets: Map<string, FontAsset>,
	source: FontSource,
	content: Uint8Array,
	shareOutline: boolean,
): FontSource {
	const { filename, format } = source;
	const existing = assets.get(filename);
	// Standard and single-axis bundles can retain identical outlines.
	// Only share alternatives: primary filenames are public.
	if (shareOutline) {
		for (const [name, asset] of assets) {
			if (
				name.endsWith(`-mono.${format}`) &&
				buffersEqual(asset.content, content)
			) {
				return { ...source, filename: name };
			}
		}
	} else if (existing && buffersEqual(existing.content, content)) {
		return source;
	}

	const path = `files/${filename}`;
	if (existing) {
		throw new Error(`Multiple distinct fonts would be written to ${path}`);
	}
	assets.set(filename, { ...source, filename: path, content });
	return source;
}

interface BuildOptions {
	css?: Pick<CSSOptions, 'display' | 'resolver'>;
	onProgress?: (progress: number) => unknown;
}

/** Build packaged font assets and matching CSS from raw font buffers. */
export async function buildFont(
	ctx: FontContext,
	config: FontBuildConfig,
	options: BuildOptions = {},
): Promise<FontBuildResult> {
	const { fonts, faces, entrypoints } = await compileFont(ctx, config, options);
	return {
		css: renderCSSAssets(config.family, faces, entrypoints, options.css),
		fonts,
		faces,
		entrypoints,
	};
}

/** Compile assets with their native CSS entrypoints. */
export async function compileFont(
	ctx: FontContext,
	config: FontBuildConfig,
	options: Pick<BuildOptions, 'onProgress'> = {},
) {
	const id = config.id ?? normalizeKebabCase(config.family);
	const result = await compileFaces(ctx, { ...config, id }, options);
	return {
		...result,
		entrypoints: planBuildEntrypoints(result.faces, config),
	};
}

/** Compile binary assets and their face map independently of stylesheet planning. */
export async function compileFaces(
	ctx: FontContext,
	config: Omit<FontBuildConfig, 'family' | 'characters'> & {
		id: string;
		characters:
			| FontBuildCharacters
			| ((coverage: UnicodeSet) => FontBuildCharacters);
	},
	options: Pick<BuildOptions, 'onProgress'> = {},
): Promise<
	Pick<FontBuildResult, 'fonts' | 'faces'> & {
		/** Target indexes with prepared outlines and no equivalent original SVG. */
		outlineTargets?: number[];
		/** Subsets for which no compatible color or outline alternative was found. */
		unsupportedColor?: string[];
	}
> {
	const { glyphtContext, compressionContext } = ctx;

	const { characters } = config;
	const plan =
		typeof characters === 'function'
			? (font: FontRef) =>
					planCharacters({
						...config,
						characters: characters(new UnicodeSet(font.unicodeRanges)),
					})
			: planCharacters({ ...config, characters });
	function prepareSource(fonts: FontRef[], data: Uint8Array) {
		const source = inspectSource(fonts, data);
		return {
			...source,
			plan: typeof plan === 'function' ? plan(source.font) : plan,
		};
	}
	const loaded = new Map<Uint8Array, ReturnType<typeof prepareSource>>();
	const refs: FontRef[] = [];
	const requested = config.formats ?? ['woff2'];
	const exportFormats = {
		woff: requested.includes('woff'),
		woff2: requested.includes('woff2'),
	};
	const assetFormats = (['woff2', 'woff'] as const).filter(
		(format) => exportFormats[format],
	);
	// Generate a unique key for each face based on its defining properties.
	const getFaceKey = (
		face: Pick<
			FontFace,
			'subset' | 'weight' | 'style' | 'axisKey' | 'sliceIndex'
		>,
	) =>
		[
			face.subset,
			face.weight,
			face.style,
			face.axisKey ?? '',
			face.sliceIndex,
		].join('|');

	// Export fonts for each axis combination and build corresponding CSS faces.
	const fontAssets = new Map<string, FontAsset>();
	const faceMap = new Map<string, FontFace>();
	const outlineTargets = new Set<number>();
	const unsupportedColor = new Set<string>();

	try {
		for (const [targetIndex, target] of config.targets.entries()) {
			let source = loaded.get(target.source);
			if (!source) {
				const data = await normalizeFontBuffer(ctx, target.source);
				const fonts = await glyphtContext.loadFonts([data]);
				refs.push(...fonts);
				source = prepareSource(fonts, data);
				loaded.set(target.source, source);
			}

			const isVariableFont = target.type === 'variable';
			const axisKey = isVariableFont ? target.axisKey : undefined;
			const subsets = exportSubsets(
				compressionContext,
				source,
				target,
				source.plan,
				{
					formats: exportFormats,
					onProgress: (progress) =>
						options.onProgress?.(
							(targetIndex + progress) / config.targets.length,
						),
				},
			);

			for await (const {
				font,
				tech,
				alternative,
				unsupported,
				previewOutlines,
				subset: subsetName,
				sliceIndex,
				unicodeRange,
				data,
			} of subsets) {
				if (unsupported) {
					unsupportedColor.add(subsetName);
				}
				if (previewOutlines) {
					outlineTargets.add(targetIndex);
				}
				// Fixed outlines have no coordinates to select: the distribution names
				// the CSS face, even when OS/2 uses a different weight or style.
				const { weight, style } =
					!isVariableFont && source.fixedOutline
						? target
						: extractFontStyle(font.styleValues);
				const retainedAxes = inspectFontAxes(font);
				// CSS and metadata share the retained ranges, not the original source axes.
				const outputAxes = Object.fromEntries(
					retainedAxes.map(({ tag, ...range }) => [tag, range]),
				);

				const faceStyle = axisKey
					? getFaceStyle(axisKey, style, outputAxes)
					: style;

				for (const format of assetFormats) {
					const content = data[format];
					if (!content) {
						continue;
					}

					const filename = generateFontFilename(
						config.id,
						subsetName,
						axisKey || weight,
						target.style,
						sliceIndex,
						format,
						alternative,
					);

					const fontSource = registerFontAsset(
						fontAssets,
						{ format, filename, ...(tech && { tech }) },
						content,
						alternative === 'mono',
					);

					const faceWeight = isVariableFont
						? outputAxes.wght
							? formatAxisValue(outputAxes.wght)
							: `${weight}`
						: weight;

					// Collapse per-format exports back into one CSS face.
					const faceKey = getFaceKey({
						subset: subsetName,
						weight: faceWeight,
						style: target.style,
						axisKey,
						sliceIndex,
					});

					const face: FontFace = faceMap.get(faceKey) ?? {
						subset: subsetName,
						weight: faceWeight,
						style: faceStyle,
						isVariable: isVariableFont,
						unicodeRange,
						sources: [],
						axisKey,
						...(target.style !== faceStyle
							? { variantStyle: target.style }
							: {}),
						...(isVariableFont ? { axes: retainedAxes } : {}),
						stretch: axisKey ? getFaceStretch(axisKey, outputAxes) : null,
						sliceIndex,
					};

					if (
						!face.sources.some(
							(source) =>
								source.format === format &&
								source.filename === fontSource.filename,
						)
					) {
						face.sources.push(fontSource);
					}
					faceMap.set(faceKey, face);
				}
			}
		}
	} finally {
		await Promise.all(refs.map((font) => font.destroy()));
	}

	return {
		fonts: [...fontAssets.values()],
		faces: [...faceMap.values()],
		...(outlineTargets.size && { outlineTargets: [...outlineTargets] }),
		...(unsupportedColor.size && { unsupportedColor: [...unsupportedColor] }),
	};
}
