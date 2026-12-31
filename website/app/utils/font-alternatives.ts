import {
	type FontAlternative,
	type FontComparison,
	normalizeSearchValue,
} from './search.ts';

// Spacing is a design goal, not a promise of identical line breaks. Use it
// only for documented matches, including the registry's Open Metric Fonts.
const spacing = { kind: 'spacing' } as const;
const style = (reason: string): FontComparison => ({ kind: 'style', reason });

const helvetica = {
	inter: style('Tall lowercase letters keep small text clear on screen.'),
	aileron: style(
		'Slightly wider spacing and a curved foot on the lowercase “l”.',
	),
};

const comicSans = {
	'comic-relief': spacing,
	'comic-neue': style(
		'A handwritten feel with smoother curves and lighter strokes.',
	),
};

// Order is the recommendation order. Only real, filtered search hits are shown.
const alternatives: Record<string, Record<string, FontComparison>> = {
	Aptos: {
		sawtooth: style('Tall lowercase letters, but text may wrap differently.'),
	},
	'Aptos Serif': { 'morrow-serif': spacing },
	Arial: { arimo: spacing },
	'Arial Black': { aerie: spacing },
	'Arial Nova': { 'aerie-nova': spacing },
	Avenir: {
		sen: style('Round geometric shapes with a softer, more open feel.'),
	},
	'Avenir Next LT Pro': { onward: spacing },
	Bierstadt: { sawtooth: spacing },
	'Bodoni MT': { parma: spacing },
	'Book Antiqua': { vellum: spacing },
	Calibri: { carlito: spacing },
	'Century Gothic': { compass: spacing },
	'Century Schoolbook': { hornbook: spacing },
	'Comic Sans': comicSans,
	'Comic Sans MS': comicSans,
	Consolas: {
		inconsolata: style('Narrow, evenly spaced letters for reading code.'),
	},
	'Courier New': { cousine: spacing },
	Futura: {
		jost: style(
			'Similar geometric shapes, but a double-storey “a” by default.',
		),
		'plus-jakarta-sans': style(
			'Round shapes and sharp points, with taller lowercase letters.',
		),
	},
	Georgia: { gelasio: spacing },
	'Georgia Pro': { peachtree: spacing },
	Gotham: {
		montserrat: style('Wide, geometric capitals inspired by city signs.'),
	},
	Helvetica: helvetica,
	'Helvetica Neue': helvetica,
	Impact: { anvil: spacing },
	'Microsoft Sans Serif': { ordinal: spacing },
	'Palatino Linotype': { loggia: spacing },
	'Proxima Nova': {
		figtree: style('Low crossbars on capitals and rounder lowercase letters.'),
	},
	Rockwell: { quarry: spacing },
	'Segoe Print': { penmark: spacing },
	'Segoe UI': { selawik: spacing },
	Tahoma: { tamarack: spacing },
	'Times New Roman': { tinos: spacing },
	'Trade Gothic Next': { wharf: spacing },
	'Trebuchet MS': { mangonel: spacing },
	Univers: { orbis: spacing },
	Verdana: { glade: spacing },
	'Verdana Pro': { 'glade-pro': spacing },
};

const key = (name: string) => normalizeSearchValue(name).replace(/\s+/g, ' ');
const byName = new Map<string, [string, FontAlternative][]>();
for (const [original, comparisons] of Object.entries(alternatives)) {
	byName.set(
		key(original),
		Object.entries(comparisons).map(([id, comparison]) => [
			id,
			{ original, ...comparison },
		]),
	);
}

export const alternativeTargetIds = () =>
	new Set([...byName.values()].flatMap((entries) => entries.map(([id]) => id)));

export const getFontAlternatives = (query: string) => byName.get(key(query));
