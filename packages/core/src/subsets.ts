import { UnicodeSet } from '@ayuhito/unicode-set';
import {
	type CharacterSetSettings,
	type ExportedFont,
	type ExportFontsSettings,
	exportFonts,
	formatUnicodeRanges,
} from '@glypht/bundler-utils';

import { compressionLevels, exportColor, type Subset } from './color/export';
import { inspectSubsetTables } from './color/inspect';
import { planColor } from './color/policy';
import type { FontContext } from './context';
import {
	type inspectSource,
	type TargetSettings,
	targetSettings,
} from './targets';
import type { FontBuildConfig, FontBuildTarget, WebFontFormat } from './types';
import { getSlicedSubsets, isBundled } from './utils/subsets';

type Compression = FontContext['compressionContext'];

export function planCharacters(config: FontBuildConfig) {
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
	const selections = characterSets.map((selection) => ({
		...selection,
		requested: { includeUnicodeRanges: [...selection.codepoints.ranges()] },
	}));
	return {
		selections,
		slicedSubsets,
		includeCharacters: keepAllCharacters
			? ('all' as const)
			: selections.map(({ requested }) => requested),
		features: config.featureSettings,
	};
}

export async function* exportSubsets(
	compression: Compression,
	source: ReturnType<typeof inspectSource>,
	target: FontBuildTarget,
	plan: ReturnType<typeof planCharacters>,
	options: Pick<ExportFontsSettings, 'formats' | 'onProgress'>,
) {
	const { selections, includeCharacters } = plan;
	const settings = targetSettings(
		source,
		target,
		includeCharacters,
		plan.features,
	);
	const color = planColor(source, target, settings, selections);
	const tech = color?.tech;
	const expected = color?.expected;
	const exportedFonts = await exportFonts(
		compression,
		[color?.settings ?? settings],
		{ ...options, ...compressionLevels },
	);
	const subsets: Subset[] = [];
	for (const exported of exportedFonts) {
		const { font, charsetNameOrIndex } = exported;
		// Unnamed selections use their input index, or null for a single selection.
		const index = charsetNameOrIndex ?? 0;
		const selection =
			includeCharacters === 'all'
				? { subset: 'full', sliceIndex: 0, requested: 'all' as const }
				: (color?.selection ??
					(typeof index === 'number' && selections[index]));
		if (!selection) {
			throw new Error('Exported font has no matching character selection');
		}
		if (selection.requested !== 'all' && !font.unicodeRanges.length) {
			continue;
		}
		const tables = inspectSubsetTables(font.data);
		if (expected && tables.tech !== expected) {
			throw new Error(`Invalid ${expected} output`);
		}
		subsets.push({ ...selection, exported, tables, settings });
	}
	if (color?.fallback) {
		await exportColor(
			compression,
			subsets,
			source.font,
			options.formats,
			color.fallback,
		);
	}

	for (const {
		exported,
		tables,
		subset,
		sliceIndex = 0,
		requested,
		fallback,
		settings,
	} of subsets) {
		const { font, data } = exported;
		const unicodeRange =
			requested === 'all'
				? ''
				: formatUnicodeRanges(font.unicodeRanges).join(', ').toUpperCase();
		const unsupported =
			!expected &&
			!fallback &&
			(tables.tech === 'color-COLRv1' || source.color?.svgOnly);
		const face = { font, subset, sliceIndex, unicodeRange, unsupported };
		yield {
			...face,
			tech: fallback ? tables.tech : tech,
			alternative: tech === 'color-SVG' ? ('svg' as const) : undefined,
			data:
				expected || fallback
					? data
					: await subsetFormats(compression, settings, requested, data, tables),
		};
		if (fallback) {
			yield { ...face, ...fallback };
		}
	}
}

async function subsetFormats(
	compression: Compression,
	settings: TargetSettings,
	requested: CharacterSetSettings | 'all',
	data: ExportedFont['data'],
	{ emptyOutlines, emptyColor }: ReturnType<typeof inspectSubsetTables>,
) {
	if (!emptyColor && !(emptyOutlines && data.woff2)) {
		return data;
	}

	const retry = async (format: WebFontFormat) => {
		const subset = { ...settings, includeCharacters: requested };
		if (emptyColor) {
			subset.dropTables = ['COLR'];
		}
		// WOFF2 normalization removes padding from an otherwise empty glyf
		// table. WOFF1 must not inherit this change when both are requested.
		if (format === 'woff2' && emptyOutlines) {
			subset.retainNotdefOutline = true;
		}
		const [output] = await exportFonts(compression, [subset], {
			formats: { [format]: true },
			...compressionLevels,
		});
		const content = output?.data[format];
		if (!content) {
			throw new Error(`Missing ${format} subset`);
		}
		if (
			format === 'woff' ||
			(emptyOutlines && inspectSubsetTables(output.font.data).emptyOutlines)
		) {
			return content;
		}
		return smallerWoff2(compression, output.font.data, content);
	};

	return {
		woff2: data.woff2 && (await retry('woff2')),
		woff: emptyColor && data.woff ? await retry('woff') : data.woff,
	};
}

// Brotli quality 10 can beat 11 on these tiny subsets. Keep 11 on ties.
async function smallerWoff2(
	compression: Compression,
	font: Uint8Array,
	original: Uint8Array,
) {
	const alternative = await compression.compressFromTTF(font, {
		algorithm: 'woff2',
		level: 10,
	});
	return alternative.length < original.length ? alternative : original;
}
