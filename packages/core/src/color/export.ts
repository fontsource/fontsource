import { UnicodeSet } from '@ayuhito/unicode-set';
import {
	type CharacterSetSettings,
	type ExportedFont,
	type ExportFontsSettings,
	exportFonts,
} from '@glypht/bundler-utils';
import type { FontRef } from '@glypht/core';

import type { FontContext } from '../context';
import type { TargetSettings } from '../targets';
import { inspectSubsetTables, subsetSvg } from './inspect';
import type { ColorFallback } from './policy';

type Compression = FontContext['compressionContext'];
export const compressionLevels = { woff2Compression: 11, woffCompression: 15 };

export interface Subset {
	subset: string;
	sliceIndex?: number;
	requested: CharacterSetSettings | 'all';
	exported: ExportedFont;
	tables: ReturnType<typeof inspectSubsetTables>;
	settings: TargetSettings;
	fallback?: {
		alternative: 'svg' | 'mono';
		tech?: 'color-SVG';
		data: ExportedFont['data'];
	};
}

async function restoreArtwork(
	compression: Compression,
	subsets: Subset[],
	font: FontRef,
	formats: ExportFontsSettings['formats'],
) {
	// Some fonts expose all artwork through stylistic sets. Retry only
	// unpainted subsets and keep the result only if it restores paint.
	const sets = font.features.filter(({ tag }) =>
		/^ss(0[1-9]|1\d|20)$/.test(tag),
	);
	const unpainted = sets.length
		? subsets.filter(({ tables }) => !tables.hasColor)
		: [];
	if (unpainted[0]) {
		const features = {
			...Object.fromEntries(sets.map(({ tag }) => [tag, true])),
			...unpainted[0].settings.features,
		};
		const alternatives = await exportFonts(
			compression,
			unpainted.map(({ settings, requested }) => ({
				...settings,
				features,
				includeCharacters: requested,
			})),
			{ formats, ...compressionLevels },
		);
		for (const [index, subset] of unpainted.entries()) {
			const exported = alternatives[index];
			if (!exported) {
				continue;
			}
			const tables = inspectSubsetTables(exported.font.data);
			if (!tables.hasColor) {
				continue;
			}
			subset.exported = exported;
			subset.tables = tables;
			subset.settings = { ...subset.settings, features };
		}
	}
}

export async function exportColor(
	compression: Compression,
	subsets: Subset[],
	font: FontRef,
	formats: ExportFontsSettings['formats'],
	{ tech: required, tables, svg }: ColorFallback,
) {
	const split = required === 'color-SVG';
	if (!split) {
		await restoreArtwork(compression, subsets, font, formats);
	}
	const painted = split
		? subsets
		: subsets.filter(({ tables }) => tables.canUseOutlines);
	if (!painted.length) {
		return;
	}

	// Replay the requested selection: bidi mirroring can add characters.
	const alternatives = await exportFonts(
		compression,
		painted.map(({ settings, requested }) => ({
			...settings,
			...tables,
			includeCharacters: requested,
		})),
		{ formats: svg ? { ttf: true } : formats, ...compressionLevels },
	);
	await Promise.all(
		painted.map(async (subset, index) => {
			const output = alternatives[index];
			if (
				!output ||
				!new UnicodeSet(subset.exported.font.unicodeRanges).equals(
					new UnicodeSet(output.font.unicodeRanges),
				)
			) {
				throw new Error(`Invalid fallback coverage for ${subset.subset}`);
			}
			const bytes = svg ? subsetSvg(svg, output.font.data) : output.font.data;
			const { emptyOutlines, tech } = inspectSubsetTables(bytes);
			if (emptyOutlines || ((svg || split) && tech !== 'color-SVG')) {
				throw new Error(`Invalid fallback for ${subset.subset}`);
			}
			const { data } = output;
			if (svg && formats.woff2) {
				data.woff2 = await compression.compressFromTTF(bytes, {
					algorithm: 'woff2',
					level: compressionLevels.woff2Compression,
				});
			}
			if (svg && formats.woff) {
				data.woff = await compression.compressFromTTF(bytes, {
					algorithm: 'woff',
					level: compressionLevels.woffCompression,
				});
			}
			subset.fallback = {
				alternative: svg || split ? 'svg' : 'mono',
				// Only outline-less fonts require SVG support to be readable.
				tech: required,
				data,
			};
		}),
	);
}
