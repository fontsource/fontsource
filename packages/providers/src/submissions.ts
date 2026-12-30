import * as css from '@ayuhito/unicode-set/css';
import type { FontContext } from '@fontsource-utils/core';
import { compareStrings } from '@fontsource-utils/formats/content';
import {
	type Family,
	familyDistributionSchema,
	familySchema,
	type SourceFamily,
	sourceFamilySchema,
} from '@fontsource-utils/formats/family';

import { assertSampleCoverage, sampleCodepoints } from './coverage.ts';
import { resolveDistributionSources } from './distribution.ts';
import { parseIcons } from './icons.ts';
import { inspectSource } from './source.ts';
import { sourceVariants } from './variants.ts';

export { normalizeText } from './candidate.ts';
export { createLanguageMatcher } from './languages.ts';

export function parseSubmission(id: string, data: unknown) {
	const metadata = sourceFamilySchema.parse(data);
	if (metadata.id !== id) {
		throw new Error(`sources/${id} metadata ID must be ${id}`);
	}
	metadata.classifications = Array.from(
		new Set(metadata.classifications),
	).toSorted(compareStrings);
	return metadata;
}

// The registry reads a Git snapshot; contributors read their working tree.
export async function inspectSources(
	ctx: FontContext,
	metadata: SourceFamily,
	paths: readonly string[],
	read: (path: string) => Uint8Array | Promise<Uint8Array>,
) {
	const directory = `sources/${metadata.id}`;
	const remaining = new Set(paths);
	for (const { path } of metadata.sourceFiles) {
		if (!remaining.delete(path)) {
			throw new Error(`${directory}/${path} is missing or declared twice`);
		}
	}
	if (remaining.size) {
		throw new Error(
			`${metadata.id} metadata must declare every source file: ${[...remaining].join(', ')}`,
		);
	}
	const sources: Family['sources'] = [];
	for (const file of metadata.sourceFiles.toSorted((a, b) =>
		compareStrings(a.path, b.path),
	)) {
		sources.push(
			await inspectSource(
				ctx,
				`${directory}/${file.path}`,
				await read(file.path),
				file.variant,
			),
		);
	}
	return sources;
}

// An explicit language list takes precedence. Otherwise keep the author's
// primary language even when its full exemplar set wasn't detected.
export function submissionLanguages(
	{ languages, primaryLanguage }: SourceFamily,
	infer: () => string[],
) {
	const selected = new Set(languages ?? infer());
	if (languages === undefined && primaryLanguage) {
		selected.add(primaryLanguage);
	}
	return [...selected].sort(compareStrings);
}

export function submissionVariants(
	{ id, sampleText }: SourceFamily,
	sources: Family['sources'],
) {
	familySchema.shape.sources.parse(sources);
	const sample = sampleCodepoints(sampleText);
	if (sample.size) {
		for (const { path, inspection } of sources) {
			assertSampleCoverage(
				id,
				path,
				sample,
				css.parse(inspection.unicodeRange),
			);
		}
	}
	const distribution = familyDistributionSchema.parse({
		...sourceVariants(sources),
		characters: 'all',
	});
	return resolveDistributionSources(distribution, { sources }, id);
}

export function submissionIcons(
	metadata: SourceFamily,
	sources: Family['sources'],
	contents: string,
) {
	if (!metadata.classifications.includes('symbols')) {
		throw new Error(
			`${metadata.id} has icons but is not classified as symbols`,
		);
	}
	return parseIcons(
		`sources/${metadata.id}/icons.codepoints`,
		contents,
		sources,
	);
}
