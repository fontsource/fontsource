import type { GetTaxonomyResponse } from '@fontsource-utils/api';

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
