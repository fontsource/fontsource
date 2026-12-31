import { UnicodeSet } from '@ayuhito/unicode-set';
import * as css from '@ayuhito/unicode-set/css';
import { z } from 'zod';

import {
	covers,
	type Position,
	positions,
	sampleKey,
	setSize,
} from './pairing-selection.ts';
import { PackageVersionSchema } from './published-packages.ts';
import { IdSchema, LanguageIdSchema, UnicodeRangeSchema } from './views.ts';

export {
	covers,
	type Position,
	positions,
	sampleKey,
	setSize,
	supportsPairings,
} from './pairing-selection.ts';

const weight = z.number().min(1).max(1000);
export const PairingQuerySchema = z.object({
	language: LanguageIdSchema.max(64)
		.optional()
		.describe('Explicit sample, e.g. en or fr_Latn.'),
	preferred: LanguageIdSchema.max(64)
		.optional()
		.describe('Language hint; falls back to the family sample.'),
	weight: z.coerce.number().min(1).max(1000).optional(),
	italic: z.literal('1').optional(),
	view: z
		.literal('candidates')
		.optional()
		.describe(
			'Return additional candidates with coverage for local text filtering.',
		),
});
export type PairingQuery = z.infer<typeof PairingQuerySchema>;

const FaceSchema = z.object({
	id: IdSchema,
	name: z.string(),
	classification: z.string(),
	weight,
	italic: z.boolean(),
	variable: z.boolean(),
	version: PackageVersionSchema,
	files: z.array(
		z.object({
			file: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*\.woff2$/),
			range: UnicodeRangeSchema,
		}),
	),
	coverage: UnicodeRangeSchema.optional(),
});
const RoleSchema = z.object({
	language: LanguageIdSchema,
	text: z.object({ heading: z.string(), body: z.string() }),
	anchor: FaceSchema.nullable(),
	companions: z.array(FaceSchema),
});
export const FontPairingsSchema = z.object({
	id: IdSchema,
	name: z.string(),
	defaultRole: z.enum(positions),
	heading: RoleSchema.describe(
		'Use this family for headings; companions are body fonts.',
	),
	body: RoleSchema.nullable().describe(
		'Use this family for body text; null for heading-only families.',
	),
});
export type FontPairings = z.infer<typeof FontPairingsSchema>;

// Only the selected, pinned files leave the API. Sheets and ranking tables are internal.
export interface Sheet {
	weight: string;
	files: { file: string; bytes: number; range: number }[];
}
export interface FaceFamily {
	id: string;
	name: string;
	classifications: string[];
	versions: { static: string; variable?: string };
	ranges: string[];
	sheets: Record<string, Sheet>;
}
export interface Choice {
	id: string;
	weight: number;
}
export interface Shortlist {
	weight: number;
	italicWeight?: number;
	// A static weight can have its own optical measurements. Unmeasured faces
	// (including intermediate variable instances) share one ordering.
	orders: Record<string, { public?: number[]; candidates: number[] }>;
}
export interface FamilyPairings {
	family: FaceFamily;
	excludedLanguages?: string[];
	choices: Choice[];
	language: string;
	defaultRole: Position;
	heading: Shortlist[];
	body: Shortlist[] | null;
}
export interface PairingIndex {
	families: Record<string, string>;
	companions: Record<string, FaceFamily>;
	samples: Record<
		string,
		{ heading: string; body: string; groups: Record<Position, number> }
	>;
}
export function specimen(
	sample: { heading: string; body: string },
	language: string,
	position: Position,
) {
	const { heading, body } = sample;
	return {
		heading,
		body:
			position === 'heading' && language === 'en'
				? body +
					' The riverside path follows the old railway for two miles before turning into the woods.'
				: body,
	};
}

export function weightRange(family: FaceFamily, italic: boolean) {
	const sheet = family.sheets[italic ? 'wght-italic.css' : 'wght.css'];
	if (!sheet) {
		return;
	}
	const [min, max = min] = sheet.weight.split(' ').map(Number);
	return { min, max };
}
// Published ranges are immutable and shared by multiple weights and styles.
const parsedRanges = new WeakMap<FaceFamily, UnicodeSet[]>();
function rangeSet(family: FaceFamily, index: number) {
	let sets = parsedRanges.get(family);
	if (!sets) {
		sets = [];
		parsedRanges.set(family, sets);
	}
	sets[index] ??= css.parse(family.ranges[index]);
	return sets[index];
}

const coverages = new WeakMap<Sheet, UnicodeSet>();
function sheetCoverage(family: FaceFamily, sheet: Sheet) {
	let result = coverages.get(sheet);
	if (!result) {
		result = UnicodeSet.unionAll(
			sheet.files.map((f) => rangeSet(family, f.range)),
		);
		coverages.set(sheet, result);
	}
	return result;
}

function matchingSheet(
	family: FaceFamily,
	weight: number,
	italic: boolean,
	text: string,
	variable: boolean,
) {
	if (variable) {
		const bounds = weightRange(family, italic);
		if (!bounds || weight < bounds.min || weight > bounds.max) {
			return;
		}
	}
	const suffix = italic ? '-italic.css' : '.css';
	const sheet = family.sheets[(variable ? 'wght' : weight) + suffix];
	if (sheet && covers(text, sheetCoverage(family, sheet))) {
		return sheet;
	}
	return undefined;
}

export function canShow(family: FaceFamily, weight: number, text: string) {
	return Boolean(
		matchingSheet(family, weight, false, text, false) ??
			matchingSheet(family, weight, false, text, true),
	);
}

function face(
	family: FaceFamily,
	weight: number,
	italic: boolean,
	text: string,
	includeCoverage: boolean,
) {
	function available(variable: boolean) {
		const sheet = matchingSheet(family, weight, italic, text, variable);
		if (!sheet) {
			return;
		}
		const coverage = sheetCoverage(family, sheet);
		// Later CSS rules take precedence for overlapping ranges.
		const chars = new Set(Array.from(text, (c) => c.codePointAt(0) ?? 0));
		let bytes = 0;
		const files: { file: string; range: string }[] = [];
		for (const f of [...sheet.files].reverse()) {
			const range = family.ranges[f.range];
			const set = rangeSet(family, f.range);
			const before = chars.size;
			for (const c of chars) {
				if (set.has(c)) {
					chars.delete(c);
				}
			}
			if (chars.size < before) {
				bytes += f.bytes;
				files.push({ file: f.file, range });
			}
			if (!chars.size) {
				break;
			}
		}
		return { bytes, files: files.reverse(), coverage, variable };
	}
	const regular = available(false);
	const variable = available(true);
	const best =
		variable && (!regular || variable.bytes < regular.bytes)
			? variable
			: regular;
	if (!best) {
		return null;
	}
	const version = best.variable
		? family.versions.variable
		: family.versions.static;
	if (!version) {
		throw new Error('Missing published version');
	}
	return {
		id: family.id,
		name: family.name,
		classification: family.classifications[0],
		version,
		variable: best.variable,
		weight,
		italic,
		files: best.files,
		coverage: includeCoverage ? css.format(best.coverage) : undefined,
	};
}

// Lookup and trim only: no package inspection, scoring or reordering on a request.
export function projectPairings(
	index: PairingIndex,
	record: FamilyPairings,
	query: PairingQuery,
): FontPairings {
	const { family } = record;
	const expanded = query.view === 'candidates';
	const select = (
		position: Position,
		lists: Shortlist[],
		language: string,
	): FontPairings['heading'] => {
		const sample = Object.hasOwn(index.samples, language)
			? index.samples[language]
			: undefined;
		const text = sample
			? specimen(sample, language, position)
			: { heading: '', body: '' };
		const empty = { language, text, anchor: null, companions: [] };
		if (!sample || record.excludedLanguages?.includes(language)) {
			return empty;
		}
		const list = lists[sample.groups[position]];
		const italic = query.italic === '1';
		const weight = query.weight ?? (italic ? list.italicWeight : list.weight);
		if (!weight) {
			return empty;
		}
		const anchor = face(family, weight, italic, text[position], false);
		if (!anchor) {
			return empty;
		}
		const order = (!italic && list.orders[weight]) || list.orders.default;
		const choices = expanded
			? order.candidates
			: (order.public ?? order.candidates.slice(0, setSize));
		const companions = choices.map((i) => {
			const choice = record.choices[i];
			const other = face(
				index.companions[choice.id],
				choice.weight,
				false,
				text[position === 'heading' ? 'body' : 'heading'],
				expanded,
			);
			if (!other) {
				throw new Error('Missing published companion');
			}
			return other;
		});
		return { language, text, anchor, companions };
	};
	const role = (position: Position, lists: Shortlist[]) => {
		const language = sampleKey(
			query.language ?? query.preferred ?? record.language,
		);
		const result = select(position, lists, language);
		return !query.language &&
			language !== record.language &&
			!result.companions.length
			? select(position, lists, record.language)
			: result;
	};
	return {
		id: family.id,
		name: family.name,
		defaultRole: record.defaultRole,
		heading: role('heading', record.heading),
		body: record.body && role('body', record.body),
	};
}
