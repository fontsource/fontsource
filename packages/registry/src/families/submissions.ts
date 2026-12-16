import {
	type FontContext,
	type FontInspection,
	inspectFont,
} from '@fontsource-utils/core';
import { summarizeFont } from '@fontsource-utils/core/inspection';

import { sourceVariants } from '../providers/provider-distribution.ts';
import { compareStrings, sha256 } from '../shared.ts';
import { assertSampleCoverage, sampleCodepoints } from './coverage.ts';
import { resolveDistributionSources } from './distribution.ts';
import {
	type Family,
	familyDistributionSchema,
	familySchema,
	type SourceFamily,
	sourceFamilySchema,
} from './schema.ts';

export { normalizeText } from '../shared.ts';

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
	for (const path of paths) {
		if (!/\.(?:otf|ttf)$/i.test(path)) {
			throw new Error(`${directory}/${path} must be a TTF or OTF source`);
		}
	}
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
	const coverage: FontInspection['unicodeRanges'][] = [];
	for (const file of metadata.sourceFiles.toSorted((a, b) =>
		compareStrings(a.path, b.path),
	)) {
		const contents = await read(file.path);
		const inspected = await inspectFont(ctx, new Uint8Array(contents)).catch(
			(error: unknown) => {
				throw new Error(
					`${directory}/${file.path}: ${error instanceof Error ? error.message : error}`,
					{ cause: error },
				);
			},
		);
		sources.push({
			path: `${directory}/${file.path}`,
			sha256: sha256(contents),
			size: contents.byteLength,
			variant: file.variant,
			inspection: summarizeFont(inspected),
		});
		coverage.push(inspected.unicodeRanges);
	}
	return { sources, coverage };
}

export function submissionVariants(
	{ id, sampleText }: SourceFamily,
	{ sources, coverage }: Awaited<ReturnType<typeof inspectSources>>,
) {
	familySchema.shape.sources.parse(sources);
	const sample = sampleCodepoints(sampleText);
	for (const [index, ranges] of coverage.entries()) {
		assertSampleCoverage(id, sources[index].path, sample, ranges);
	}
	const distribution = familyDistributionSchema.parse({
		...sourceVariants(sources),
		characters: 'all',
	});
	return resolveDistributionSources(distribution, { sources }, id);
}
