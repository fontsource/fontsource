import { generateCSS, type UrlResolver } from '@fontsource-utils/core/css';

import type { FontManifest, FontPageMetadata } from '@/utils/font-package';
import { jsDelivrResolver } from '../../utils/cdn';

type FontDisplay = 'auto' | 'swap' | 'block' | 'fallback' | 'optional';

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
	styles: FontPageMetadata['styles'];
	weights: number[];
	axis?: string;
	display: FontDisplay;
	delivery: 'package' | 'cdn';
}

const fontDisplays: FontDisplay[] = [
	'swap',
	'fallback',
	'optional',
	'block',
	'auto',
];

const packageResolver =
	(packageName: string): UrlResolver =>
	({ source }) =>
		`${packageName}/files/${source.filename}`;

export function staticWeights(
	faces: FontManifest['faces'],
	styles: FontPageMetadata['styles'],
) {
	const weights = new Set(
		faces.flatMap(({ weight }) => (typeof weight === 'number' ? [weight] : [])),
	);
	return [...weights].filter((weight) =>
		styles.every((style) =>
			faces.some((face) => face.weight === weight && face.style === style),
		),
	);
}

// A weight recommended for multiple styles has to work in every selected face.
export function sharedVariableWeights(
	faces: FontManifest['faces'],
	axis: string,
	styles: FontPageMetadata['styles'],
) {
	let min = Number.NEGATIVE_INFINITY;
	let max = Number.POSITIVE_INFINITY;
	for (const face of faces) {
		if (face.axisKey === axis && styles.includes(face.style)) {
			const [low, high = low] = String(face.weight).split(' ').map(Number);
			min = Math.max(min, low);
			max = Math.min(max, high);
		}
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
	const resolver =
		delivery === 'package'
			? packageResolver(`@fontsource${axis ? '-variable' : ''}/${id}`)
			: jsDelivrResolver(id, Boolean(axis), version);
	const key = axis?.toLowerCase();
	const entrypoints = key
		? Object.keys(manifest.entrypoints).filter((name) =>
				[`${key}.css`, `${key}-italic.css`].includes(name.toLowerCase()),
			)
		: styles.flatMap((style) =>
				weights.map(
					(weight) => `${weight}${style === 'normal' ? '' : '-italic'}.css`,
				),
			);
	// Entrypoints define face membership and order, including split Unicode subsets.
	const indices = new Set(
		entrypoints.flatMap((filename) => manifest.entrypoints[filename] ?? []),
	);
	const faces = Array.from(indices, (index) => manifest.faces[index]).filter(
		(face) => styles.includes(face.style),
	);
	return generateCSS(manifest.family, faces, { display, resolver });
};

const buildFamilyUsageCSS = (
	metadata: FontPageMetadata,
	isVariable: boolean,
	weight?: number,
	style?: FontPageMetadata['styles'][number],
	declarations: string[] = [],
) => {
	const family =
		`${metadata.family}${isVariable ? ' Variable' : ''}`.replaceAll("'", "\\'");

	const rules = [
		`font-family: '${family}', ${fallbackFamilies[metadata.category]}`,
		...(weight === undefined ? [] : [`font-weight: ${weight}`]),
		...(style ? [`font-style: ${style.split(' ').slice(0, 2).join(' ')}`] : []),
		...declarations,
	];
	const selector = declarations.length ? '.specimen' : 'body';
	return `${selector} {\n  ${rules.join(';\n  ')};\n}`;
};

export {
	buildFamilyUsageCSS,
	buildFamilyUseCSS,
	type FontDisplay,
	fontDisplays,
};
