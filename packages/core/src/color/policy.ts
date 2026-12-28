import { UnicodeSet } from '@ayuhito/unicode-set';

import {
	atDefaultAxes,
	type inspectSource,
	type TargetSettings,
} from '../targets';
import type { FontBuildTarget, FontCharacterSet } from '../types';
import type { NativeSvg } from './inspect';

const svgTables = { passthroughTables: ['SVG ', 'CPAL'], dropTables: ['COLR'] };
const outlines = { dropTables: ['COLR', 'CPAL'] };

export interface ColorFallback {
	tables: Pick<
		TargetSettings,
		'dropTables' | 'passthroughTables' | 'retainNotdefOutline'
	>;
	svg?: NativeSvg;
	tech?: 'color-SVG';
}

// Never change a distribution to fit the artwork. An automatic "extra" set
// can be empty for this source even when another weight needs it.
export function planColor<T extends FontCharacterSet>(
	source: ReturnType<typeof inspectSource>,
	target: FontBuildTarget,
	settings: TargetSettings,
	selections: T[],
) {
	const { color, fixedOutline, font } = source;
	const tech = target.type === 'static' ? target.tech : undefined;
	if (tech || color?.svgOnly || color?.split) {
		const coverage = new UnicodeSet(font.unicodeRanges);
		const [first, second] = selections.filter(
			({ codepoints }) => !codepoints.isDisjointFrom(coverage),
		);
		const whole =
			fixedOutline &&
			target.type === 'static' &&
			(!selections.length ||
				(!second && first?.codepoints.isSupersetOf(coverage)));
		const wholeSvg = {
			...(color?.keepPalette
				? svgTables
				: { ...outlines, passthroughTables: ['SVG '] }),
			// Keep glyf nonempty after pruning the COLR layer outlines.
			retainNotdefOutline: true,
		};
		if (tech) {
			if (!whole) {
				throw new Error('Color alternatives require a whole static font');
			}
			return {
				tech,
				expected: tech,
				settings:
					tech === 'color-SVG' ? { ...settings, ...wholeSvg } : settings,
			};
		}
		if (color?.svgOnly) {
			// Keep the original glyph order, including alternate glyphs.
			return whole
				? {
						expected: 'color-SVG' as const,
						selection: first,
						settings: {
							fonts: settings.fonts,
							enableSubsetting: false as const,
						},
					}
				: undefined;
		}
		if (whole) {
			return {
				expected: 'color-COLRv1' as const,
				fallback: { tech: 'color-SVG' as const, tables: wholeSvg },
			};
		}
	}
	if (!color) {
		return;
	}
	// SVG paths cannot interpolate. Use the author's outlines for a range
	// or a static instance pinned away from the original coordinates.
	if (
		target.type === 'static' &&
		color.nativeSvg &&
		atDefaultAxes(source, settings)
	) {
		return { fallback: { svg: color.nativeSvg, tables: svgTables } };
	}
	return { fallback: { tables: outlines } };
}
