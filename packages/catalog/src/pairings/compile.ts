import {
	type Choice,
	canShow,
	type FamilyPairings,
	type PairingIndex,
	type Position,
	positions,
	type Shortlist,
	setSize,
	specimen,
	weightRange,
} from '@fontsource-utils/formats/pairings';

import type { Catalog, Family } from './data.ts';
import { recipes } from './featured.ts';
import {
	type Candidate,
	companionScore,
	decision,
	display,
	refineEnglish,
	roleMatch,
	selectCandidates,
	sortCandidates,
} from './ranking.ts';
import { defaultLanguage, type Samples } from './samples.ts';

const weights = (family: Family, italic = false) =>
	Object.keys(family.sheets)
		.filter((key) => (italic ? /^\d+-italic\.css$/ : /^\d+\.css$/).test(key))
		.map((key) => Number.parseInt(key, 10))
		.sort((a, b) => a - b);

function fitted(family: Family, weight: number, italic = false) {
	const range = weightRange(family, italic);
	if (range && weight >= range.min && weight <= range.max) {
		return weight;
	}
	const available = weights(family, italic);
	if (!available.length && range) {
		return Math.max(range.min, Math.min(weight, range.max));
	}
	return available.reduce((best, w) =>
		Math.abs(w - weight) < Math.abs(best - weight) ? w : best,
	);
}

function isLatinText(text: string) {
	return (
		/[A-Za-z]/.test(text) &&
		!Array.from(text).some(
			(c) => /\p{L}/u.test(c) && !/\p{Script=Latin}/u.test(c),
		)
	);
}

const textRecipes = recipes.filter((r) => r.scene !== 'Code');
function defaultPosition(family: Family): Position {
	if (display(family)) {
		return 'heading';
	}
	return textRecipes.some((r) => r.heading === family.id) &&
		!textRecipes.some((r) => r.body === family.id)
		? 'heading'
		: 'body';
}

// Languages with the same eligible companions have the same ranking. Compute
// that equivalence once per pool, not for every family and every weight.
interface Group {
	language: string;
	text: string;
	latin: boolean;
	fonts: Set<Family>;
	featured: boolean;
}
function groupFor(
	pool: Family[],
	position: Position,
	language: string,
	text: string,
	region?: string,
) {
	const target = position === 'heading' ? 'body' : 'heading';
	const latin = isLatinText(text);
	const featured = recipes.some((r) => r.language === language);
	const fonts = pool.filter((f) => {
		if (region && !f.scripts.includes(region)) {
			return false;
		}
		// Curated roles can have nonstandard weights. Check those after identifying the anchor.
		return (
			featured || canShow(f, fitted(f, target === 'body' ? 400 : 600), text)
		);
	});
	return {
		key:
			featured || language === 'en'
				? language
				: JSON.stringify([latin, ...fonts.map((f) => f.id)]),
		group: { language, text, latin, fonts: new Set(fonts), featured },
	};
}

// Only curated languages can change the weight or score of a particular
// pair. All other groups share one sorted pool per role and script treatment.
function rankPool(
	family: Family,
	position: Position,
	pool: Iterable<Family>,
	latin: boolean,
	curated?: Group,
) {
	const target = position === 'heading' ? 'body' : 'heading';
	const featured = curated
		? recipes.filter(
				(r) => r[position] === family.id && r.language === curated.language,
			)
		: [];
	const rows: Candidate[] = [];
	for (const f of pool) {
		if (f.id === family.id) {
			continue;
		}
		const recipe = featured.find((r) => r[target] === f.id);
		const scene = recipe?.scene ?? 'Website';
		const override = decision(
			position === 'heading' ? family.id : f.id,
			position === 'body' ? family.id : f.id,
			scene,
		);
		if (
			override === 'exclude' ||
			(!roleMatch(f, target, 'Website') && override !== 'pin')
		) {
			continue;
		}
		const w = fitted(f, target === 'heading' ? (recipe?.weight ?? 600) : 400);
		if (
			target === 'body' &&
			latin &&
			f.sheets[`${w}.css`]?.metrics?.flatLatin &&
			override !== 'pin'
		) {
			continue;
		}
		if (curated && !canShow(f, w, curated.text)) {
			continue;
		}
		const score =
			companionScore(family, f, target, scene) +
			(recipe ? 12 : 0) +
			(override === 'pin' ? 24 : 0);
		rows.push({
			family: f,
			weight: w,
			score,
			editorial: recipe || override === 'pin' ? 'keep' : override,
		});
	}
	const sorted = sortCandidates(family.id, rows);
	const measured = new Map<number, typeof sorted>();
	if (latin && rows.length > 1) {
		for (const w of weights(family)) {
			const sheet = family.sheets[`${w}.css`];
			if (sheet.metrics) {
				measured.set(w, sortCandidates(family.id, rows, sheet));
			}
		}
	}
	return { sorted, measured };
}

function shortlist(
	family: Family,
	position: Position,
	{ language, fonts }: Group,
	{ sorted, measured }: ReturnType<typeof rankPool>,
	choice: (row: Candidate) => number,
): Shortlist {
	const target = position === 'heading' ? 'body' : 'heading';
	const requested =
		position === 'heading'
			? (textRecipes.find(
					(r) => r.heading === family.id && r.language === language,
				)?.weight ?? 600)
			: 400;
	const weight = fitted(family, requested);
	const italicWeight =
		weights(family, true).length || family.sheets['wght-italic.css']
			? fitted(family, requested, true)
			: undefined;
	function order(rows: typeof sorted) {
		// The browser needs the full eligible pool to filter private text.
		const candidates = selectCandidates(rows, fonts);
		const visible =
			language === 'en' && candidates.length > setSize
				? refineEnglish(family.id, target, candidates.slice(0, 20))
				: undefined;
		return { candidates: candidates.map(choice), public: visible?.map(choice) };
	}

	const base = order(sorted);
	const orders: Shortlist['orders'] = { default: base };
	if (measured.size && base.candidates.length > 1) {
		const original = JSON.stringify(base);
		for (const [weight, rows] of measured) {
			const ranked = order(rows);
			if (JSON.stringify(ranked) !== original) {
				orders[weight] = ranked;
			}
		}
	}
	return { weight, italicWeight, orders };
}

export function compiler(catalog: Catalog, samples: Samples) {
	const pool = Object.values(catalog);
	const regional = Object.entries(samples).filter(([, s]) => s.region);
	const groups: Record<Position, Group[]> = { heading: [], body: [] };
	const languages: PairingIndex['samples'] = {};
	for (const position of positions) {
		const ids = new Map<string, number>();
		const target = position === 'heading' ? 'body' : 'heading';
		for (const [language, sample] of Object.entries(samples)) {
			const text = specimen(sample, language, position)[target];
			const { key, group } = groupFor(
				pool,
				position,
				language,
				text,
				sample.region,
			);
			let index = ids.get(key);
			if (index === undefined) {
				index = groups[position].push(group) - 1;
				ids.set(key, index);
			}
			languages[language] ??= {
				heading: sample.heading,
				body: sample.body,
				groups: { heading: 0, body: 0 },
			};
			languages[language].groups[position] = index;
		}
	}
	function compile(family: Family): FamilyPairings {
		// The same face recurs across many weights and languages. Store it once.
		const choices: Choice[] = [];
		const ids = new Map<number, Map<Family, number>>();
		function choice({ family, weight }: Candidate): number {
			let byFamily = ids.get(weight);
			if (!byFamily) {
				byFamily = new Map<Family, number>();
				ids.set(weight, byFamily);
			}
			let slot = byFamily.get(family);
			if (slot === undefined) {
				slot = choices.push({ id: family.id, weight }) - 1;
				byFamily.set(family, slot);
			}
			return slot;
		}
		function role(position: Position) {
			const shared = new Map<boolean, ReturnType<typeof rankPool>>();
			return groups[position].map((group) => {
				const { latin, featured } = group;
				let ranks = featured
					? rankPool(family, position, group.fonts, latin, group)
					: shared.get(latin);
				if (!ranks) {
					ranks = rankPool(family, position, pool, latin);
					shared.set(latin, ranks);
				}
				return shortlist(family, position, group, ranks, choice);
			});
		}

		return {
			family,
			choices,
			excludedLanguages: regional.flatMap(([id, { region }]) =>
				region && !family.scripts.includes(region) ? [id] : [],
			),
			language: defaultLanguage(family),
			defaultRole: defaultPosition(family),
			heading: role('heading'),
			body: display(family) ? null : role('body'),
		};
	}
	return { languages, compile };
}
