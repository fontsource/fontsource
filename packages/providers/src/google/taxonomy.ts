import { compareStrings } from '@fontsource-utils/formats/content';
import type { Family, Taxonomy } from '@fontsource-utils/formats/family';
import type { GitSnapshot } from '@fontsource-utils/git';
import { parse } from 'csv-parse/sync';

import type { GoogleFamily } from './metadata.ts';

type FontClassification = Family['classifications'][number];

const GOOGLE_CLASSIFICATION_MAP: Record<string, FontClassification> = {
	DISPLAY: 'display',
	HANDWRITING: 'handwriting',
	MONOSPACE: 'monospace',
	SANS_SERIF: 'sans-serif',
	SERIF: 'serif',
	SLAB_SERIF: 'slab-serif',
	SYMBOLS: 'symbols',
};

const STRUCTURAL_CLASSIFICATIONS = new Set<FontClassification>([
	'sans-serif',
	'serif',
	'slab-serif',
]);

export const normalizeGoogleClassifications = (
	family: GoogleFamily,
): FontClassification[] => {
	const classifications = new Set<FontClassification>();
	for (const value of [family.stroke, ...family.classifications]) {
		if (!value) {
			continue;
		}
		const classification = GOOGLE_CLASSIFICATION_MAP[value];
		if (!classification) {
			throw new Error(
				`${family.name} has unsupported Google classification ${value}`,
			);
		}
		classifications.add(classification);
	}

	const category = GOOGLE_CLASSIFICATION_MAP[family.category];
	if (!category) {
		throw new Error(
			`${family.name} has unsupported Google category ${family.category}`,
		);
	}
	if (
		!STRUCTURAL_CLASSIFICATIONS.has(category) ||
		![...classifications].some((value) => STRUCTURAL_CLASSIFICATIONS.has(value))
	) {
		classifications.add(category);
	}
	return [...classifications].toSorted(compareStrings);
};

// Google scores degrees and variable coordinates; Fontsource publishes only
// strong whole-family assertions as binary discovery tags.
const MIN_GOOGLE_TAG_SCORE = 50;
const IGNORED_GOOGLE_TAGS = new Set([
	'display/display',
	'monospace/monospace',
	'not-text/symbols',
	'special-use/symbols',
]);

const normalizeGoogleTag = (value: string): string => {
	const parts = value
		.split('/')
		.filter(Boolean)
		.map((part) =>
			part
				.toLowerCase()
				.replace(/['’]/g, '')
				.replace(/[^a-z0-9]+/g, '-')
				.replace(/^-|-$/g, ''),
		);
	if (parts.length !== 2 || parts.some((part) => !part)) {
		throw new Error(`Unsupported Google tag ${value}`);
	}
	return parts.join('/');
};

export const readGoogleTags = (
	snapshot: GitSnapshot,
	taxonomy: Taxonomy,
): Map<string, string[]> => {
	const path = 'tags/all/families.csv';
	if (!snapshot.paths.includes(path)) {
		throw new Error(`Missing Google tag assignments at ${path}`);
	}
	const tagsByFamily = new Map<string, Set<string>>();
	const rows: string[][] = parse(snapshot.read(path), {
		skip_empty_lines: true,
	});
	for (const [index, row] of rows.entries()) {
		if (row.length !== 4) {
			throw new Error(`Invalid Google tag row ${index + 1}`);
		}
		const [family, coordinates, sourceTag, sourceScore] = row;
		if (!family || coordinates === undefined || !sourceTag || !sourceScore) {
			throw new Error(`Incomplete Google tag row ${index + 1}`);
		}
		const score = Number(sourceScore);
		if (!Number.isFinite(score) || score < 0 || score > 100) {
			throw new Error(`Invalid Google tag score on row ${index + 1}`);
		}
		if (coordinates || score < MIN_GOOGLE_TAG_SCORE) {
			continue;
		}

		const tag = normalizeGoogleTag(sourceTag);
		if (tag.startsWith('quality/') || IGNORED_GOOGLE_TAGS.has(tag)) {
			continue;
		}
		if (!taxonomy.tags[tag]) {
			throw new Error(`Unknown canonical tag for Google ${sourceTag}`);
		}
		const tags = tagsByFamily.get(family) ?? new Set<string>();
		tags.add(tag);
		tagsByFamily.set(family, tags);
	}
	return new Map(
		[...tagsByFamily].map(([family, tags]) => [
			family,
			[...tags].toSorted(compareStrings),
		]),
	);
};
