import { type FontStyle, generateCSS } from '@fontsource-utils/core/css';

import { fontPackageName, jsDelivrResolver } from '@/utils/cdn';
import type { FontDisplay } from '@/utils/font-display';
import {
	type FontManifest,
	type FontPageMetadata,
	installationStylesheet,
} from '@/utils/font-package';

const fallbackFamilies: Record<FontPageMetadata['category'], string> = {
	'sans-serif': 'sans-serif',
	serif: 'serif',
	display: 'serif',
	handwriting: 'cursive',
	monospace: 'monospace',
	icons: 'sans-serif',
	other: 'sans-serif',
};

interface FamilyUseCSSOptions {
	manifest: FontManifest;
	id: string;
	version: string;
	styles: FontStyle[];
	weights: number[];
	axis?: string;
	display: FontDisplay;
	delivery: 'package' | 'cdn';
}

export function indexStaticWeights(faces: FontManifest['faces']) {
	// Hundreds of Unicode slices can describe the same weight/style pair.
	const available = new Map<number, Set<FontStyle>>();
	for (const { weight, style } of faces) {
		if (typeof weight !== 'number') {
			continue;
		}
		const present = available.get(weight);
		if (present) {
			present.add(style);
		} else {
			available.set(weight, new Set([style]));
		}
	}
	return (styles: FontStyle[]) =>
		[...available].flatMap(([weight, present]) =>
			styles.every((style) => present.has(style)) ? [weight] : [],
		);
}

// A weight recommended for multiple styles has to work in every selected face.
export function sharedVariableWeights(
	faces: FontManifest['faces'],
	axis: string,
	styles: FontStyle[],
) {
	const ranges = new Set<number | string>();
	for (const face of faces) {
		if (face.axisKey === axis && styles.includes(face.style)) {
			ranges.add(face.weight);
		}
	}
	let min = Number.NEGATIVE_INFINITY;
	let max = Number.POSITIVE_INFINITY;
	for (const weight of ranges) {
		const [low, high = low] = String(weight).split(' ').map(Number);
		min = Math.max(min, low);
		max = Math.min(max, high);
	}
	return Number.isFinite(min) && min <= max ? { min, max } : undefined;
}

const buildFamilyUseCSS = ({
	manifest,
	id,
	version,
	styles,
	weights,
	axis,
	display,
	delivery,
}: FamilyUseCSSOptions) => {
	const variable = Boolean(axis);
	const packageName = fontPackageName(id, variable);
	const key = axis?.toLowerCase();
	const entrypoints = key
		? Object.keys(manifest.entrypoints).filter((name) => {
				const file = name.toLowerCase();
				return (
					file === installationStylesheet(key, 'normal') ||
					file === installationStylesheet(key, 'italic')
				);
			})
		: styles.flatMap((style) =>
				weights.map((weight) => installationStylesheet(weight, style)),
			);
	// Entrypoints define face membership and order, including split Unicode subsets.
	const indices = new Set(
		entrypoints.flatMap((filename) => manifest.entrypoints[filename] ?? []),
	);
	const faces = Array.from(indices, (index) => manifest.faces[index]).filter(
		(face) => styles.includes(face.style),
	);
	return generateCSS(manifest.family, faces, {
		display,
		resolver:
			delivery === 'package'
				? ({ source }) => `${packageName}/files/${source.filename}`
				: jsDelivrResolver(id, variable, version),
	});
};

const buildFamilyUsageCSS = (
	metadata: FontPageMetadata,
	isVariable: boolean,
	weight: number,
	style: FontStyle,
	declarations: string[] = [],
) => {
	const family =
		`${metadata.family}${isVariable ? ' Variable' : ''}`.replaceAll("'", "\\'");

	const rules = [
		`font-family: '${family}', ${fallbackFamilies[metadata.category]}`,
		`font-weight: ${weight}`,
		`font-style: ${style.split(' ').slice(0, 2).join(' ')}`,
		...declarations,
	];
	const selector = declarations.length ? '.specimen' : 'body';
	return `${selector} {\n  ${rules.join(';\n  ')};\n}`;
};

export { buildFamilyUsageCSS, buildFamilyUseCSS, type FontDisplay };
