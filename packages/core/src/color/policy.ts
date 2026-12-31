import { UnicodeSet } from '@ayuhito/unicode-set';

import {
	atDefaultAxes,
	type inspectSource,
	type TargetSettings,
} from '../targets';
import type { FontBuildTarget, FontCharacterSet, FontSource } from '../types';
import type { inspectSubsetTables } from './inspect';
import type { NativeSvg } from './svg';

interface WholeSvg {
	kind: 'whole-svg';
	keepPalette: boolean;
}

export type Primary = 'original' | WholeSvg;

export type Alternative =
	| { kind: 'mono'; previewOutlines: boolean }
	| { kind: 'subset-svg'; svg: NativeSvg }
	| WholeSvg;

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
	const complete =
		color?.kind === 'colr' && color.svgCoverage === 'complete'
			? color
			: undefined;
	const split = complete?.hasTrueType && !complete.outlinesCoverPaint;
	if (tech || color?.kind === 'svg' || split) {
		const coverage = new UnicodeSet(font.unicodeRanges);
		const [first, second] = selections.filter(
			({ codepoints }) => !codepoints.isDisjointFrom(coverage),
		);
		const whole =
			fixedOutline &&
			target.type === 'static' &&
			(!selections.length ||
				(!second && first?.codepoints.isSupersetOf(coverage)));
		const wholeSvg: WholeSvg = {
			kind: 'whole-svg',
			keepPalette: complete?.usesPalette ?? false,
		};
		if (tech) {
			if (!whole) {
				throw new Error('Color alternatives require a whole static font');
			}
			return {
				tech,
				expected: tech,
				primary: tech === 'color-SVG' ? wholeSvg : undefined,
			};
		}
		if (color?.kind === 'svg') {
			// Keep the original glyph order, including alternate glyphs.
			return whole
				? {
						primary: 'original' as const,
						expected: 'color-SVG' as const,
						selection: first,
					}
				: { unsupported: true };
		}
		if (whole) {
			return { expected: 'color-COLRv1' as const, alternative: wholeSvg };
		}
	}
	if (!color) {
		return;
	}
	// Fixed SVG paths cannot follow a range or a non-default instance.
	if (
		target.type === 'static' &&
		complete?.outlinesCoverPaint &&
		atDefaultAxes(source, settings)
	) {
		return { alternative: { kind: 'subset-svg' as const, svg: complete.svg } };
	}
	// An original preview with matching SVG need not switch to monochrome.
	const previewOutlines =
		color.svgCoverage === 'none' || color.svgCoverage === 'partial';
	return { alternative: { kind: 'mono' as const, previewOutlines } };
}

export interface SourceHints {
	tech?: FontSource['tech'];
	alternative?: 'svg' | 'mono';
	unsupported?: boolean;
	previewOutlines?: boolean;
}

export function primarySource(
	plan: ReturnType<typeof planColor>,
	tables: ReturnType<typeof inspectSubsetTables>,
	paired: boolean,
): SourceHints {
	if (paired) {
		return { tech: 'color-COLRv1' };
	}
	if (plan?.tech) {
		return {
			tech: plan.tech,
			alternative: plan.tech === 'color-SVG' ? 'svg' : undefined,
		};
	}
	return {
		unsupported: !plan?.expected && (tables.colrv1 || plan?.unsupported),
	};
}

// Whole SVG has no usable outlines, so the browser must support SVG.
// Subset alternatives both require verified outlines and need no tech hint.
export function alternativeSource(
	alternative: Alternative,
	tables: ReturnType<typeof inspectSubsetTables>,
): SourceHints | undefined {
	if (alternative.kind === 'whole-svg') {
		return { alternative: 'svg', tech: 'color-SVG' };
	}
	if (!tables.outlinesCoverPaint) {
		return;
	}
	return alternative.kind === 'subset-svg'
		? { alternative: 'svg' }
		: { alternative: 'mono', previewOutlines: alternative.previewOutlines };
}
