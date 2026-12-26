import { UnicodeSet } from '@ayuhito/unicode-set';
import {
	type CharacterSetSettings,
	exportFonts,
	type FamilySettings,
	formatUnicodeRanges,
	type SubsetAxisSetting,
} from '@glypht/bundler-utils';
import type { FontRef, StyleValues } from '@glypht/core';

import type { FontContext } from './context';
import { type CSSOptions, renderCSSAssets } from './css/assets';
import { getSlicedSubsets, isBundled, planCSSEntrypoints } from './css/planner';
import { readSfntTables } from './inspection';
import { inspectFontAxes } from './inspection/axes';
import { normalizeFontBuffer } from './normalize';
import type {
	FontAsset,
	FontBuildConfig,
	FontBuildResult,
	FontFace,
	FontSource,
	FontStyle,
	VariableAxisConfig,
} from './types';
import {
	extractStyleValue,
	formatAxisValue,
	formatSlantValue,
	formatStyle,
	generateStaticFilename,
	generateVariableFilename,
	normalizeKebabCase,
} from './utils';
import { getFaceStretch, getFaceStyle, pickAxisConfig } from './utils/variable';

export { UnicodeSet };

const VARIABLE_STYLE_AXIS_MAP: Partial<Record<string, keyof StyleValues>> = {
	wght: 'weight',
	wdth: 'width',
	ital: 'italic',
	slnt: 'slant',
};

const buffersEqual = (left: Uint8Array, right: Uint8Array): boolean => {
	if (left.byteLength !== right.byteLength) {
		return false;
	}
	return left.every((value, index) => value === right[index]);
};

/** Convert Glypht style values into Fontsource weight/style metadata. */
const extractFontStyle = (
	styleValues: StyleValues,
): { weight: number; style: FontStyle } => {
	const weight = extractStyleValue(styleValues.weight);
	const italicValue = extractStyleValue(styleValues.italic);
	const slantValue = extractStyleValue(styleValues.slant);

	if (italicValue > 0) {
		return { weight, style: 'italic' };
	}

	if (slantValue !== 0) {
		const style: FontStyle = `oblique ${formatSlantValue({
			min: slantValue,
			max: slantValue,
		})}`;

		return { weight, style };
	}

	return { weight, style: 'normal' };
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

function inspectSource(fonts: FontRef[]) {
	const [font] = fonts;
	if (!font || fonts.length !== 1) {
		throw new Error('Expected one face per build source');
	}
	const sourceAxes = inspectFontAxes(font);
	return { font, sourceAxes, fixedOutline: sourceAxes.length === 0 };
}

function targetSettings(
	{ font, sourceAxes, fixedOutline }: ReturnType<typeof inspectSource>,
	target: FontBuildConfig['targets'][number],
	includeCharacters: CharacterSetSettings[] | 'all',
	features: Record<string, boolean> = {},
): FamilySettings {
	const sourceWeight = font.styleValues.weight;

	if (target.type === 'static') {
		const [min, max] = fixedOutline
			? [1, 1000] // CSS weight descriptor, not an axis coordinate.
			: sourceWeight.type === 'variable'
				? [sourceWeight.value.min, sourceWeight.value.max]
				: [sourceWeight.value, sourceWeight.value];
		if (!(target.weight >= min && target.weight <= max)) {
			throw new Error(
				`Source does not support requested weight ${target.weight}`,
			);
		}
	}

	const styleValues: Partial<Record<keyof StyleValues, SubsetAxisSetting>> =
		Object.fromEntries<SubsetAxisSetting>(
			Object.entries(font.styleValues).map(([key, value]) => [
				key,
				{ type: 'single', value: extractStyleValue(value) },
			]),
		);
	const axes: Record<string, SubsetAxisSetting> = {};
	// Glypht preserves unspecified axes. Pin defaults before retaining the requested bundle.
	for (const axis of font.axes) {
		axes[axis.tag] = { type: 'single', value: axis.defaultValue };
	}
	if (target.type === 'static' && sourceWeight.type === 'variable') {
		styleValues.weight = { type: 'single', value: target.weight };
	}
	const { italic, slant } = font.styleValues;
	if (italic.type === 'variable') {
		styleValues.italic = {
			type: 'single',
			value: target.style === 'italic' ? italic.value.max : 0,
		};
	} else if (slant.type === 'variable') {
		const { min, max, defaultValue } = slant.value;
		const upright = min <= 0 && max >= 0 ? 0 : defaultValue;
		const tilted =
			Math.abs(min - upright) > Math.abs(max - upright) ? min : max;
		styleValues.slant = {
			type: 'single',
			value: target.style === 'normal' ? upright : tilted,
		};
	} else if (
		!fixedOutline &&
		formatStyle(extractFontStyle(font.styleValues).style) !==
			formatStyle(target.style)
	) {
		throw new Error(`Source does not support requested style ${target.style}`);
	}
	const axisConfig =
		target.type === 'variable'
			? pickAxisConfig(target.axes, target.axisKey)
			: undefined;
	for (const [tag, range] of Object.entries(axisConfig ?? {})) {
		if (!range) {
			continue;
		}
		const sourceAxis = sourceAxes.find((axis) => axis.tag === tag);
		const min = Number(range.min);
		const max = Number(range.max);
		if (
			!sourceAxis ||
			!Number.isFinite(min) ||
			!Number.isFinite(max) ||
			min > max ||
			min < sourceAxis.min ||
			max > sourceAxis.max
		) {
			throw new Error(
				`Source does not support requested ${tag} range ${min} ${max}`,
			);
		}
		const setting: SubsetAxisSetting = {
			type: 'variable',
			value: { min, max },
		};
		const key = VARIABLE_STYLE_AXIS_MAP[tag];
		if (key) {
			styleValues[key] = setting;
		} else {
			axes[tag] = setting;
		}
	}
	return {
		// Each target binds exactly one face; no family grouping or shared style inference.
		fonts: [{ font }],
		enableSubsetting: true,
		...(target.type === 'static' && target.tech === 'color-SVG'
			? {
					dropTables: ['COLR', 'CPAL'],
					passthroughTables: ['SVG '],
					// Keep glyf nonempty after pruning the COLR layer outlines.
					retainNotdefOutline: true,
				}
			: {}),
		styleValues,
		axes,
		// Glypht/HarfBuzz defaults retain shaping features and drop discretionary
		// alternates. An empty override is intentional, not "keep all features".
		features,
		includeCharacters,
	};
}

// A missing paint table can produce blank glyphs instead of browser fallback.
function checkColorFont(
	bytes: Uint8Array,
	tech: NonNullable<FontSource['tech']>,
) {
	const { records, data } = readSfntTables(bytes);
	const colr = records.get('COLR');
	const svg = records.has('SVG ');
	const valid =
		tech === 'color-SVG'
			? svg && !colr && !records.has('CPAL')
			: !svg &&
				colr &&
				colr.length >= 2 &&
				data.getUint16(colr.offset) === 1 &&
				records.has('CPAL');
	if (!valid) {
		throw new Error(`Invalid ${tech} output`);
	}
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
			if (tech) {
				const whole =
					keepAllCharacters ||
					(characterSets.length === 1 &&
						characterSets[0]?.codepoints.isSupersetOf(
							new UnicodeSet(source.font.unicodeRanges),
						));
				if (!source.fixedOutline || !whole) {
					throw new Error('Color alternatives require a whole static font');
				}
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
					woff2Compression: 11, // Max
					woffCompression: 15, // Max
					onProgress: (progress) =>
						options.onProgress?.(
							(targetIndex + progress) / config.targets.length,
						),
				},
			);

			for (const exported of exportedFonts) {
				if (tech) {
					checkColorFont(exported.font.data, tech);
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

				for (const format of assetFormats) {
					const content = exported.data[format];
					if (!content) {
						continue;
					}

					const filename =
						isVariableFont && axisKey
							? generateVariableFilename(
									familyId,
									subsetName,
									axisKey,
									target.style,
									sliceIndex,
									format,
								)
							: generateStaticFilename(
									familyId,
									subsetName,
									weight,
									style,
									sliceIndex,
									format,
									tech,
								);

					const assetFilename = `files/${filename}`;
					const existingAsset = fontAssets.get(assetFilename);
					if (existingAsset && !buffersEqual(existingAsset.content, content)) {
						throw new Error(
							`Multiple distinct fonts would be written to ${assetFilename}`,
						);
					}
					if (!existingAsset) {
						const asset = {
							filename: assetFilename,
							format,
							content,
							...(tech && { tech }),
						};
						fontAssets.set(assetFilename, asset);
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
						face.sources.push({ format, filename, ...(tech && { tech }) });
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
