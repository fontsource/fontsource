import type {
	GetFamilyResponse,
	GetTaxonomyResponse,
} from '@fontsource-utils/api';

import type { FontRecommendation } from './search.ts';

export function recommendationLabel({ kind, original }: FontRecommendation) {
	switch (kind) {
		case 'replacement':
			return `Replacement for ${original}`;
		case 'spacing':
			return `Similar spacing to ${original}`;
		case 'style':
			return `Similar in style to ${original}`;
	}
}

// Only describe the specific migrations documented in registry/README.md.
const migrationNotes: Record<string, Record<string, string>> = {
	finlandica: {
		'finlandica-headline': 'Closest to the original Finlandica design.',
		'finlandica-text': 'Designed for reading longer passages.',
	},
	'arima-madurai': {
		arima: 'Weights range from 100 to 700. Keep Arima Madurai for 800 or 900.',
	},
	'big-shoulders-display': {
		'big-shoulders': 'Set optical size (opsz) to 72 for the display design.',
	},
	'big-shoulders-text': {
		'big-shoulders': 'Set optical size (opsz) to 10 for the text design.',
	},
};

export function recommendationReason(
	recommendation: FontRecommendation,
	id: string,
) {
	switch (recommendation.kind) {
		case 'spacing':
			return 'Text tends to wrap in the same places.';
		case 'style':
			return recommendation.reason;
		case 'replacement':
			return migrationNotes[recommendation.originalId]?.[id];
	}
}

export function tagLabel(taxonomy: GetTaxonomyResponse, id: string) {
	const tag = taxonomy.tags[id];
	if (!tag) {
		return undefined;
	}
	const group = taxonomy.tagGroups[id.split('/')[0]];
	if (group) {
		for (const key in taxonomy.tags) {
			if (key !== id && taxonomy.tags[key].label === tag.label) {
				return `${tag.label} ${group.label}`;
			}
		}
	}
	return tag.label;
}

const axisLabels: Record<string, string> = {
	CASL: 'Casual',
	CRSV: 'Cursive',
	FILL: 'Fill',
	GRAD: 'Grade',
	MONO: 'Monospace',
	SOFT: 'Softness',
	WONK: 'Wonky',
	opsz: 'Optical size',
	slnt: 'Slant',
	wdth: 'Width',
	wght: 'Weight',
};

const fontWeightNames: Readonly<Record<number, string>> = {
	100: 'Thin',
	200: 'Extra light',
	300: 'Light',
	400: 'Regular',
	500: 'Medium',
	600: 'Semibold',
	700: 'Bold',
	800: 'Extra bold',
	900: 'Black',
};

export const formatWeightLabel = (weight: number) =>
	fontWeightNames[weight]
		? `${fontWeightNames[weight]} ${weight}`
		: String(weight);

type DesktopFile = Pick<
	GetFamilyResponse['sources'][number],
	'type' | 'format' | 'weight' | 'style' | 'declaredVariant'
>;

export const getSourceFormats = (sources: DesktopFile[]) => [
	...new Set(sources.map(({ format }) => format.toUpperCase())),
];

// The ZIP contains registry originals, not a file per web package face.
export function getDesktopFileSummary(sources: DesktopFile[]) {
	const formats = getSourceFormats(sources);
	const count = sources.length;
	if (formats.length > 1) {
		return `${count} files (${formats.join(' and ')})`;
	}
	const [first] = sources;
	const variable = sources.every((source) => source.type === 'variable');
	const files = `${count === 1 ? 'one' : count} ${variable ? 'variable ' : ''}${formats[0]} ${count === 1 ? 'file' : 'files'}`;
	const { weight, declaredVariant } = first;
	if (
		typeof weight !== 'number' &&
		sources.every(
			(source) =>
				typeof source.weight !== 'number' &&
				source.weight.min === weight.min &&
				source.weight.max === weight.max,
		)
	) {
		return `${files} (weights ${weight.min}–${weight.max})`;
	}
	if (
		count === 1 &&
		first.type === 'static' &&
		typeof weight === 'number' &&
		first.style === 'normal' &&
		(!declaredVariant ||
			(declaredVariant.weight === weight && declaredVariant.style === 'normal'))
	) {
		return `${files} (${formatWeightLabel(weight)})`;
	}
	return files;
}

const formatCodepoint = (point: number) =>
	`U+${point.toString(16).toUpperCase().padStart(4, '0')}`;

const formatFontLabel = (value: string) =>
	value
		.split(/[-_/]/)
		.filter(Boolean)
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
		.join(' ');

const getAxisLabel = (axis: string) => axisLabels[axis] ?? axis.toUpperCase();

export { fontWeightNames, formatCodepoint, formatFontLabel, getAxisLabel };
