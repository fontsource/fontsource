import { UnicodeSet } from '@ayuhito/unicode-set';
import * as css from '@ayuhito/unicode-set/css';
import {
	catalogStyle,
	type PublishedFamily,
} from '@fontsource-utils/formats/catalog';
import { compareStrings } from '@fontsource-utils/formats/content';
import {
	type PublishedPackageOutput as Output,
	packageAxes,
} from '@fontsource-utils/formats/published-packages';
import type { PackageOrigin } from '@fontsource-utils/registry/published';

import type { Registry } from './inputs.ts';

// Include both ends of a variable range, even when they fall between CSS steps.
const STANDARD_WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900];

function weightFacets(weight: number | string) {
	if (typeof weight === 'number') {
		return [weight];
	}

	const [min, max = min] = weight.split(' ').map(Number);
	return [min, max, ...STANDARD_WEIGHTS.filter((w) => w >= min && w <= max)];
}

// Discovery facets describe both packages, never a list of valid combinations.
export function publishedFields(outputs: Output[]) {
	const primary = outputs[0];
	return {
		family: primary.manifest.family,
		variable: outputs.some((output) => output.kind === 'variable'),
		category: primary.metadata.category,
		defSubset: primary.metadata.defaultSubset,
		subsets: [
			...new Set(outputs.flatMap((pkg) => pkg.metadata.subsets)),
		].sort(),
		weights: [
			...new Set(
				outputs.flatMap((pkg) => pkg.metadata.weights.flatMap(weightFacets)),
			),
		].sort((a, b) => a - b),
		styles: [
			...new Set(
				outputs.flatMap((pkg) => pkg.metadata.styles.map(catalogStyle)),
			),
		].sort(),
		lastModified: outputs
			.map((pkg) => pkg.manifest.sourceModified)
			.sort((a, b) => compareStrings(b, a))[0],
	};
}

function ranges(outputs: Output[]) {
	const groups = Map.groupBy(
		outputs.flatMap(({ manifest }) => manifest.faces),
		(face) => face.subset,
	);
	return Object.fromEntries(
		Array.from(groups, ([subset, faces]) => {
			const values = new Set(faces.map((face) => face.unicodeRange));
			if (values.has('')) {
				return [subset, ''];
			}
			return [
				subset,
				css.format(
					UnicodeSet.unionAll(Array.from(values, (value) => css.parse(value))),
				),
			];
		}),
	);
}

export function publishedFamily(
	outputs: Output[],
	origin: PackageOrigin,
	fields: ReturnType<typeof publishedFields>,
	axesRegistry: Registry['axes'],
): PublishedFamily {
	const { id, version } = outputs[0];
	const variable = outputs.find((output) => output.kind === 'variable');
	const axes = variable ? packageAxes(variable.manifest, axesRegistry) : false;
	if (axes && !Object.keys(axes).length) {
		throw new Error(`Missing axes for ${id}`);
	}

	return {
		...fields,
		...origin,
		type: outputs[0].metadata.provider === 'fontsource' ? 'other' : 'google',
		id,
		variable: axes,
		...(variable &&
			variable.manifest.family !== fields.family && {
				variableFamily: variable.manifest.family,
			}),
		npmVersion: version,
		packages: Object.fromEntries(
			outputs.map((output) => [output.kind, output.version]),
		),
		unicodeRange: ranges(outputs),
	};
}
