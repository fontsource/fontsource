import * as css from '@ayuhito/unicode-set/css';
import {
	compileFont,
	type FontContext,
	type WebFontFormat,
} from '@fontsource-utils/core';
import type { FontInspectionAxis } from '@fontsource-utils/core/inspection';

import type { RegistryFamilyDetail } from '../formats/views.ts';
import type { BuildInputs } from './inputs.ts';
import { historicalSubsets, replacementSubset } from './v5-imports.ts';

// Splitting name ligatures, emoji sequences or math layout across faces
// breaks shaping, even if the union of codepoints is unchanged.
function indivisibleSubset({
	symbols,
	id,
	provider,
	classifications,
}: Pick<
	RegistryFamilyDetail,
	'id' | 'provider' | 'classifications' | 'symbols'
>) {
	if (
		provider === 'google-icons' ||
		symbols?.inputModes.includes('name-ligature')
	)
		return 'icons';
	if (
		['noto-color-emoji', 'noto-emoji', 'noto-color-emoji-compat-test'].includes(
			id,
		)
	)
		return 'emoji';
	if (id.endsWith('-math')) return 'math';
	if (
		classifications.includes('symbols') ||
		['adobe-blank', 'linefont', 'wavefont'].includes(id)
	)
		return 'symbols';
	return undefined;
}

const scriptSubsets = {
	Latn: 'latin',
	Cyrl: 'cyrillic',
	Grek: 'greek',
	Arab: 'arabic',
	Hebr: 'hebrew',
	Deva: 'devanagari',
	Thai: 'thai',
	Taml: 'tamil',
	Sinh: 'sinhala',
	Mlym: 'malayalam',
	Khmr: 'khmer',
	Beng: 'bengali',
	Guru: 'gurmukhi',
	Knda: 'kannada',
	Gujr: 'gujarati',
	Telu: 'telugu',
	Armn: 'armenian',
	Geor: 'georgian',
	Brah: 'brahmi',
	Thaa: 'thaana',
	Tfng: 'tifinagh',
	Newa: 'newa',
	Copt: 'coptic',
	Runr: 'runic',
};
// Prefer one East Asian subset, in this order, unless v5 already selected one.
const cjkSubsets = {
	Kore: 'korean',
	Jpan: 'japanese',
	Hans: 'chinese-simplified',
	Hant: 'chinese-traditional',
};

export const automaticScripts = () => ({ ...scriptSubsets, ...cjkSubsets });
export const languageScript = (id: string) => id.slice(id.lastIndexOf('_') + 1);

export function automaticSubsets(
	family: Pick<
		RegistryFamilyDetail,
		'id' | 'provider' | 'classifications' | 'symbols' | 'languages'
	>,
) {
	if (indivisibleSubset(family)) return new Set<string>();
	// Use v5 names as candidates, never as proof of coverage. Core intersects
	// each definition with each source and keeps the remainder as extra.
	const names = new Set(historicalSubsets(family.id).map(replacementSubset));
	const scripts = new Set(family.languages.map(languageScript));
	for (const [script, name] of Object.entries(scriptSubsets)) {
		if (scripts.has(script)) names.add(name);
	}
	if (!Object.values(cjkSubsets).some(name => names.has(name))) {
		const selected = Object.entries(cjkSubsets).find(([script]) =>
			scripts.has(script),
		);
		if (selected) names.add(selected[1]);
	}
	if (!names.size) names.add('latin');
	return names;
}

export function planFamily(
	family: Pick<
		RegistryFamilyDetail,
		| 'id'
		| 'family'
		| 'provider'
		| 'distribution'
		| 'classifications'
		| 'symbols'
	> & {
		sources: Array<
			{ sha256: string } & (
				| { type: 'static' }
				| { type: 'variable'; axes: FontInspectionAxis[] }
			)
		>;
	},
	subsetsById: BuildInputs['subsets'],
	kind: 'static' | 'variable',
) {
	const variable = kind === 'variable';
	const distribution = family.distribution;
	// Keep coverage serializable for compilation fingerprints. Parse only on a cache miss.
	let characters: {
		subset: string;
		sliceIndex?: number;
		unicodeRange: string;
	}[];
	if (distribution.characters.type === 'all') {
		const whole = indivisibleSubset(family);
		characters = whole
			? [{ subset: whole, unicodeRange: 'U+0000-10FFFF' }]
			: Object.values(subsetsById).map(({ id, unicodeRange }) => ({
					subset: id,
					unicodeRange,
				}));
	} else {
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
				unicodeRange: subsetsById[definition].unicodeRange,
			}));
		if (selection.slicing) {
			const slices = subsetsById[selection.slicing].slices;
			const subset = selection.slicingSubset;
			if (!slices?.length || !subset) {
				throw new Error(`${family.id}: incomplete slicing definition`);
			}
			const sliced = slices.map((slice) => ({
				subset,
				sliceIndex: Number(slice.id),
				unicodeRange: slice.unicodeRange,
			}));
			// Google lists emoji slices before named text faces (digits and spaces overlap).
			characters = emojiSlices
				? [...sliced, ...characters]
				: [...characters, ...sliced];
		}
	}
	const targets = variable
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
		: (distribution.static ?? []).flatMap((target) => {
				const face = {
					type: 'static' as const,
					source: target.source,
					weight: target.weight,
					style: target.style,
				};
				// SVG documents reference the original glyph IDs. Only pass them
				// through for the indivisible emoji face, never for individual slices.
				if (family.id === 'noto-color-emoji' && distribution.characters.type === 'all') {
					return [
						{ ...face, tech: 'color-COLRv1' as const },
						{ ...face, tech: 'color-SVG' as const },
					];
				}
				return [face];
			});
	return {
		id: family.id,
		family: family.family,
		targets,
		characters,
		includeRemainingCharacters:
			(family.provider === 'google' || distribution.characters.type === 'all') &&
			!distribution.omitExtra?.includes(kind),
		formats: ['woff2'] satisfies WebFontFormat[],
		// Retain CSS numeral alternates without enabling them in stylesheets.
		featureSettings: {
			lnum: true,
			onum: true,
			pnum: true,
			tnum: true,
		},
	};
}

export function compileFamily(
	context: FontContext,
	plan: ReturnType<typeof planFamily>,
	sources: BuildInputs['sources'],
) {
	return compileFont(context, {
		...plan,
		characters: plan.characters.map(({ unicodeRange, ...selection }) => ({
			...selection,
			codepoints: css.parse(unicodeRange),
		})),
		targets: plan.targets.map((target) => {
			const source = sources.get(target.source);
			if (!source) {
				throw new Error(`${plan.id}: missing source ${target.source}`);
			}
			return { ...target, source };
		}),
	});
}

export { withLegacyImports } from './v5-imports.ts';
