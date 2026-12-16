import {
	compileFont,
	type FontBuildCharacters,
	type FontBuildConfig,
	type FontBuildTarget,
	type FontContext,
} from '@fontsource-utils/core';
import type { FontInspectionAxis } from '@fontsource-utils/core/inspection';

import type { RegistryFamilyDetail } from '../formats/views.ts';
import type { BuildInputs } from './inputs.ts';

const numericRanges = (ranges: [string, string][]): [number, number][] =>
	ranges.map(([start, end]) => [
		Number.parseInt(start, 16),
		Number.parseInt(end, 16),
	]);

export async function compileFamily(
	context: FontContext,
	family: Pick<
		RegistryFamilyDetail,
		'id' | 'family' | 'provider' | 'distribution'
	> & {
		sources: Array<
			{ sha256: string } & (
				| { type: 'static' }
				| { type: 'variable'; axes: FontInspectionAxis[] }
			)
		>;
	},
	inputs: Pick<BuildInputs, 'subsets' | 'sources'>,
	variable: boolean,
	overrides: Partial<
		Pick<FontBuildConfig, 'characters' | 'featureSettings'>
	> = {},
) {
	const distribution = family.distribution;
	const sourceBytes = (hash: string) => {
		const bytes = inputs.sources.get(hash);
		if (!bytes) throw new Error(`${family.id}: missing source ${hash}`);
		return bytes;
	};
	let characters: FontBuildCharacters = 'all';
	if (distribution.characters.type === 'subsets') {
		const selection = distribution.characters;
		// Later @font-face rules win overlapping ranges. Prefer the declared
		// default for ordinary bundles, without disturbing numbered slice order.
		const emojiSlices = selection.slicingSubset === 'emoji';
		const subsets =
			selection.slicing && !emojiSlices
				? selection.subsets
				: selection.subsets.toSorted(
						(a, b) =>
							Number(a.id === selection.defaultSubset) -
							Number(b.id === selection.defaultSubset),
					);
		// Only static packages expose the standalone emoji CSS import. Variable
		// bundles reference the numbered slices, not a second unsliced WOFF2.
		characters = subsets
			.filter(({ id }) => !(variable && emojiSlices && id === 'emoji'))
			.map(({ id, definition }) => ({
				subset: id,
				codepoints: numericRanges(inputs.subsets[definition].ranges),
			}));
		if (selection.slicing) {
			const slices = inputs.subsets[selection.slicing].slices;
			const subset = selection.slicingSubset;
			if (!slices?.length || !subset)
				throw new Error(`${family.id}: incomplete slicing definition`);
			const sliced = slices.map((slice) => ({
				subset,
				sliceIndex: Number(slice.id),
				codepoints: numericRanges(slice.ranges),
			}));
			// Google lists emoji slices before named text faces (digits and spaces overlap).
			characters = emojiSlices
				? [...sliced, ...characters]
				: [...characters, ...sliced];
		}
	}
	const targets: FontBuildTarget[] = variable
		? (distribution.variable ?? []).map((target) => {
				const source = family.sources.find(
					(source) => source.sha256 === target.source,
				);
				if (source?.type !== 'variable')
					throw new Error(
						`${family.id}: variable target requires a variable source`,
					);
				return {
					type: 'variable',
					source: sourceBytes(target.source),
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
		: (distribution.static ?? []).map((target) => ({
				type: 'static',
				source: sourceBytes(target.source),
				weight: target.weight,
				style: target.style,
			}));
	return compileFont(context, {
		id: family.id,
		family: family.family,
		targets,
		characters,
		includeRemainingCharacters:
			family.provider === 'google' && !overrides.characters,
		formats: ['woff2'],
		...overrides,
		// Retain CSS numeral alternates without enabling them in stylesheets.
		featureSettings: {
			lnum: true,
			onum: true,
			pnum: true,
			tnum: true,
			...overrides.featureSettings,
		},
	});
}
