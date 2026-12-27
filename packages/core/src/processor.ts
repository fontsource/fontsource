import { UnicodeSet } from '@ayuhito/unicode-set';
import {
	type ExportedFont,
	exportFonts,
	type FamilySettings,
	formatUnicodeRanges,
} from '@glypht/bundler-utils';
import type { FontRef } from '@glypht/core';

import type { FontContext } from './context';
import { type CSSOptions, renderCSSAssets } from './css/assets';
import { planCSSEntrypoints } from './css/planner';
import { inspectColorTechnology, inspectSubsetTables } from './inspection';
import { inspectFontAxes } from './inspection/axes';
import { normalizeFontBuffer } from './normalize';
import { extractFontStyle, inspectSource, targetSettings } from './targets';
import type {
	FontAsset,
	FontBuildConfig,
	FontBuildResult,
	FontCharacterSet,
	FontFace,
	VariableAxisConfig,
} from './types';
import { generateFontFilename } from './utils/filename';
import { formatAxisValue } from './utils/style';
import { getSlicedSubsets, isBundled } from './utils/subsets';
import { normalizeKebabCase } from './utils/text';
import { getFaceStretch, getFaceStyle } from './utils/variable';

export { UnicodeSet };

const compressionLevels = { woff2Compression: 11, woffCompression: 15 };

const buffersEqual = (left: Uint8Array, right: Uint8Array): boolean => {
	if (left.byteLength !== right.byteLength) {
		return false;
	}
	return left.every((value, index) => value === right[index]);
};

function planCharacters(config: FontBuildConfig) {
	const keepAllCharacters = config.characters === 'all';
	const characterSets =
		config.characters === 'all' ? [] : [...config.characters];
	if (!keepAllCharacters && !characterSets.length) {
		throw new Error('At least one character subset is required');
	}
	// Plan from requested slices, not emitted files. Even if every slice is
	// empty, the standalone import must stay out of the aggregate stylesheet.
	const slicedSubsets =
		config.includeRemainingCharacters && !keepAllCharacters
			? getSlicedSubsets(characterSets)
			: undefined;
	if (slicedSubsets) {
		if (characterSets.some((face) => face.subset === 'extra')) {
			throw new Error(
				'The extra subset is reserved when including remaining characters',
			);
		}
		// Glypht intersects the gaps with each source's character map. We skip
		// empty faces below, so a fully covered source emits no extra file.
		const covered = UnicodeSet.unionAll(
			characterSets.flatMap((selection) =>
				isBundled(selection, slicedSubsets) ? [selection.codepoints] : [],
			),
		);
		const codepoints = covered.complement();
		if (codepoints.size) {
			characterSets.push({ subset: 'extra', codepoints });
		}
	}
	const includeCharacters = characterSets.map(({ codepoints }) => ({
		includeUnicodeRanges: [...codepoints.ranges()],
	}));
	return { characterSets, slicedSubsets, includeCharacters, keepAllCharacters };
}

// An empty plan means 'all'; SVG passthrough also accepts a single full-coverage set.
function coversWholeFont([first, second]: FontCharacterSet[], font: FontRef) {
	if (!first) {
		return true;
	}
	return (
		!second && first.codepoints.isSupersetOf(new UnicodeSet(font.unicodeRanges))
	);
}

async function subsetFormats(
	compression: FontContext['compressionContext'],
	settings: FamilySettings,
	{ font, data, charsetNameOrIndex }: ExportedFont,
) {
	if (!settings.enableSubsetting) {
		return data;
	}

	const { emptyOutlines, emptyColor } = inspectSubsetTables(font.data);
	// WOFF2 normalization removes padding from an otherwise empty glyf table.
	// Only that format needs the source's .notdef outline.
	const retainNotdefOutline =
		!!data.woff2 && emptyOutlines && !settings.retainNotdefOutline;
	if (!retainNotdefOutline && !emptyColor) {
		return data;
	}

	// Replay the requested range, not just the reported coverage. HarfBuzz
	// can retain additional characters through bidi mirroring.
	const ranges = settings.includeCharacters;
	const requested = Array.isArray(ranges)
		? typeof charsetNameOrIndex !== 'string' && ranges[charsetNameOrIndex ?? 0]
		: ranges;
	if (!requested) {
		throw new Error('Missing subset character selection');
	}
	const retry = async (format: 'woff2' | 'woff') => {
		const [subset] = await exportFonts(
			compression,
			[
				{
					...settings,
					includeCharacters: requested,
					...(format === 'woff2' &&
						retainNotdefOutline && { retainNotdefOutline }),
					...(emptyColor && {
						dropTables: [...(settings.dropTables ?? []), 'COLR'],
					}),
				},
			],
			{ formats: { [format]: true }, ...compressionLevels },
		);
		const bytes = subset?.data[format];
		if (!bytes) {
			throw new Error(`Missing ${format} subset`);
		}
		if (format === 'woff') {
			return bytes;
		}
		if (emptyOutlines && inspectSubsetTables(subset.font.data).emptyOutlines) {
			// The source has no .notdef outline either. Leave rejection to OTS.
			return bytes;
		}
		// For these tiny fonts Brotli quality 10 can beat 11.
		const alternative = await compression.compressFromTTF(subset.font.data, {
			algorithm: 'woff2',
			level: 10,
		});
		return alternative.length < bytes.length ? alternative : bytes;
	};

	return {
		woff2: data.woff2 && (await retry('woff2')),
		woff: emptyColor && data.woff ? await retry('woff') : data.woff,
	};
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
	const result = await compileFont(ctx, config, options);
	return {
		css: renderCSSAssets(
			config.family,
			result.faces,
			result.entrypoints,
			options.css,
		),
		...result,
	};
}

/** Compile binary assets and their face map independently of CSS serialization. */
export async function compileFont(
	ctx: FontContext,
	config: FontBuildConfig,
	options: Pick<BuildOptions, 'onProgress'> = {},
): Promise<Omit<FontBuildResult, 'css'>> {
	const { glyphtContext, compressionContext } = ctx;

	const loaded = new Map<Uint8Array, ReturnType<typeof inspectSource>>();
	const refs: FontRef[] = [];
	const familyId = config.id ?? normalizeKebabCase(config.family);
	const { characterSets, slicedSubsets, includeCharacters, keepAllCharacters } =
		planCharacters(config);
	const requested = config.formats ?? ['woff2'];
	const exportFormats = {
		woff: requested.includes('woff'),
		woff2: requested.includes('woff2'),
	};
	const assetFormats = (['woff2', 'woff'] as const).filter(
		(format) => exportFormats[format],
	);
	let variable: VariableAxisConfig | undefined;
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

	try {
		for (const [targetIndex, target] of config.targets.entries()) {
			let source = loaded.get(target.source);
			if (!source) {
				const fonts = await glyphtContext.loadFonts([
					await normalizeFontBuffer(ctx, target.source),
				]);
				refs.push(...fonts);
				source = inspectSource(fonts);
				loaded.set(target.source, source);
			}

			const isVariableFont = target.type === 'variable';
			const axisKey = isVariableFont ? target.axisKey : undefined;
			const tech = isVariableFont ? undefined : target.tech;
			if (
				tech &&
				(!source.fixedOutline || !coversWholeFont(characterSets, source.font))
			) {
				throw new Error('Color alternatives require a whole static font');
			}
			if (isVariableFont) {
				variable ??= {};
				Object.assign(variable, target.axes);
			}
			const familySettings = targetSettings(
				source,
				target,
				keepAllCharacters ? 'all' : includeCharacters,
				config.featureSettings,
			);
			const exportedFonts = await exportFonts(
				compressionContext,
				[familySettings],
				{
					formats: exportFormats,
					...compressionLevels,
					onProgress: (progress) =>
						options.onProgress?.(
							(targetIndex + progress) / config.targets.length,
						),
				},
			);

			for (const exported of exportedFonts) {
				// Missing paint tables can produce blank glyphs instead of browser fallback.
				if (tech && inspectColorTechnology(exported.font.data) !== tech) {
					throw new Error(`Invalid ${tech} output`);
				}
				// Fixed outlines have no coordinates to select: the distribution names
				// the CSS face, even when OS/2 uses a different weight or style.
				const { weight, style } =
					!isVariableFont && source.fixedOutline
						? target
						: extractFontStyle(exported.font.styleValues);
				const retainedAxes = inspectFontAxes(exported.font);
				// CSS and metadata share the retained ranges, not the original source axes.
				const outputAxes = Object.fromEntries(
					retainedAxes.map(({ tag, ...range }) => [tag, range]),
				);

				// Unnamed selections use their input index, or null for a single selection.
				const index = exported.charsetNameOrIndex ?? 0;
				const selection = keepAllCharacters
					? { subset: 'full', sliceIndex: 0 }
					: typeof index === 'number' && characterSets[index];
				if (!selection) {
					throw new Error('Exported font has no matching character selection');
				}
				const { subset: subsetName, sliceIndex = 0 } = selection;
				const unicodeRange = keepAllCharacters
					? ''
					: formatUnicodeRanges(exported.font.unicodeRanges)
							.join(', ')
							.toUpperCase();
				if (!keepAllCharacters && !unicodeRange) {
					continue;
				}

				const faceStyle = axisKey
					? getFaceStyle(axisKey, style, outputAxes)
					: style;

				const data = tech
					? exported.data
					: await subsetFormats(compressionContext, familySettings, exported);
				for (const format of assetFormats) {
					const content = data[format];
					if (!content) {
						continue;
					}

					const filename = generateFontFilename(
						familyId,
						subsetName,
						axisKey || weight,
						target.style,
						sliceIndex,
						format,
						tech,
					);

					const fontSource = { format, filename, ...(tech && { tech }) };
					const assetFilename = `files/${filename}`;
					const existingAsset = fontAssets.get(assetFilename);
					if (existingAsset && !buffersEqual(existingAsset.content, content)) {
						throw new Error(
							`Multiple distinct fonts would be written to ${assetFilename}`,
						);
					}
					if (!existingAsset) {
						fontAssets.set(assetFilename, {
							...fontSource,
							filename: assetFilename,
							content,
						});
					}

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
								source.format === format && source.filename === filename,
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

	// Convert the face map into an array for CSS generation.
	const faces = Array.from(faceMap.values());

	const entrypoints = planCSSEntrypoints(faces, variable, slicedSubsets);
	return {
		fonts: [...fontAssets.values()],
		faces,
		entrypoints,
	};
}
