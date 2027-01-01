import { pathToFileURL } from 'node:url';

import { format, parse } from '@ayuhito/unicode-set/css';
import type { FontFace } from '@fontsource-utils/core/css';
import { generateFontFace, getMetricsForFamily, readMetrics } from 'fontaine';
import postcss from 'postcss';

import type { Plan } from './catalog.ts';

export type Metrics = Awaited<ReturnType<typeof readMetrics>>;

export function measure(path: string) {
	return readMetrics(pathToFileURL(path)).catch(() => null);
}

// Use one hhea reference for the family, including every style and Unicode
// slice. Browsers otherwise choose between hhea and OS/2 metrics themselves.
export function normalize(metrics: Metrics) {
	if (
		!metrics ||
		!(metrics.unitsPerEm > 0) ||
		!(metrics.ascent > 0) ||
		![
			metrics.ascent,
			metrics.descent,
			metrics.lineGap,
			metrics.unitsPerEm,
		].every(Number.isFinite)
	) {
		throw new Error(
			'Cannot normalize vertical metrics: missing or invalid source metrics',
		);
	}
	// The CSS descriptors only accept non-negative percentages.
	return {
		...metrics,
		descent: Math.abs(metrics.descent),
		lineGap: Math.max(0, metrics.lineGap),
	};
}

export function applyMetrics(css: string, metrics: NonNullable<Metrics>) {
	const percent = (value: number) =>
		`${Number(((value * 100) / metrics.unitsPerEm).toFixed(4))}%`;
	const root = postcss.parse(css);
	root.walkAtRules('font-face', (face) => {
		face.append(
			{ prop: 'ascent-override', value: percent(metrics.ascent) },
			{ prop: 'descent-override', value: percent(metrics.descent) },
			{ prop: 'line-gap-override', value: percent(metrics.lineGap) },
		);
	});
	return root.toString();
}

const nonText = new Set(['emoji', 'icons', 'math', 'symbols']);

export function hasTextFallback(plan: Plan) {
	return (
		!plan.classifications.includes('symbols') &&
		plan.characters.some((c) => !nonText.has(c.subset))
	);
}

export async function fallbackFor(
	plan: Plan,
	metrics: Metrics,
	faces: FontFace[],
) {
	const categories = plan.classifications;
	if (!metrics?.xWidthAvg || !hasTextFallback(plan)) {
		return;
	}
	const font = categories.includes('monospace')
		? 'Courier New'
		: categories.includes('serif') || categories.includes('slab-serif')
			? 'Times New Roman'
			: 'Arial';
	const local = await getMetricsForFamily(font);
	if (!local) {
		return;
	}
	// Never let a resized local font stand in for characters the webfont
	// doesn't cover. Merge repeated ranges across weights without expanding
	// individual code points or generating a fallback for each CJK slice.
	const ranges = new Set(
		faces
			.filter((face) => !nonText.has(face.subset))
			.map((face) => face.unicodeRange),
	);
	if (!ranges.size) {
		return;
	}
	return generateFontFace(metrics, {
		...(!ranges.has('') && {
			'unicode-range': format(parse([...ranges].join(', '))),
		}),
		name: `${plan.id} fallback`,
		font,
		metrics: local,
	});
}
