import type { WebFontFormat } from '@fontsource-utils/core';
import type { FontInspectionAxis } from '@fontsource-utils/core/inspection';
import { includeRemainingCharacters } from '@fontsource-utils/providers/policy';

import {
	type SelectionFamily,
	type SubsetDefinitions,
	selectCharacters,
} from './selection.ts';

type FamilyInput = SelectionFamily & {
	sources: Array<
		{ sha256: string } & (
			| { type: 'static' }
			| { type: 'variable'; axes: FontInspectionAxis[] }
		)
	>;
};

function planTargets(family: FamilyInput, kind: 'static' | 'variable') {
	const { distribution } = family;
	return kind === 'variable'
		? (distribution.variable ?? []).map((target) => {
				const source = family.sources.find(
					(source) => source.sha256 === target.source,
				);
				if (source?.type !== 'variable') {
					throw new Error(
						`${family.id}: variable target requires a variable source`,
					);
				}
				return {
					type: 'variable' as const,
					source: target.source,
					style: target.style,
					axisKey: target.axisKey,
					// Registry outputs declare separate styles; do not retain the source's ital range.
					axes: Object.fromEntries(
						source.axes
							.filter((axis) => axis.tag !== 'ital')
							.map(({ tag, ...range }) => [tag, range]),
					),
				};
			})
		: (distribution.static ?? []).map(({ source, weight, style }) => ({
				type: 'static' as const,
				source,
				weight,
				style,
			}));
}

export function planFamily(
	family: FamilyInput,
	subsets: SubsetDefinitions,
	kind: 'static' | 'variable',
	origin: 'registry' | 'submission' = 'registry',
) {
	const { characters } = family.distribution;
	const includeExtra = includeRemainingCharacters(family, kind);
	const standardLatin =
		includeExtra &&
		!family.symbols &&
		Boolean(subsets.latin) &&
		(characters.type === 'all' ||
			(!characters.slicing &&
				characters.defaultSubset === 'latin' &&
				characters.subsets.every(({ id, definition }) => id === definition)));
	return {
		output: {
			kind,
			defaultSubset:
				characters.type === 'subsets' ? characters.defaultSubset : undefined,
			legacyImports: origin === 'registry' || Boolean(family.symbols),
		},
		compilation: {
			id: family.id,
			targets: planTargets(family, kind),
			characters: selectCharacters(family, subsets, kind),
			axisDefaults: family.distribution.axisDefaults,
			includeRemainingCharacters: includeExtra,
			standardLatin,
			formats: ['woff2'] satisfies WebFontFormat[],
			// Retain CSS numeral alternates without enabling them in stylesheets.
			featureSettings: {
				lnum: true,
				onum: true,
				pnum: true,
				tnum: true,
			},
		},
	};
}

export type FamilyPlan = ReturnType<typeof planFamily>;

export { compileFamily } from './compile.ts';
export { planOutput } from './output.ts';
export {
	automaticScripts,
	indivisibleSubset,
	languageScript,
	requiredDefinitions,
	selectDefinitions,
} from './selection.ts';
