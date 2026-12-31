import { lstat, readdir, readFile } from 'node:fs/promises';
import { basename, join, relative, resolve } from 'node:path';

import { type FontContext, withFontContext } from '@fontsource-utils/core';
import {
	compileFamily,
	planFamily,
	planOutput,
	selectDefinitions,
} from '@fontsource-utils/distribution';
import { sha256 } from '@fontsource-utils/formats/content';
import { parseJson } from '@fontsource-utils/formats/json';
import { packageKinds } from '@fontsource-utils/formats/package';
import { packageOutput } from '@fontsource-utils/formats/package-output';
import { normalizeText } from '@fontsource-utils/providers/families';
import { createLanguageMatcher } from '@fontsource-utils/providers/languages';
import {
	inspectSources,
	parseSubmission,
	submissionIcons,
	submissionLanguages,
	submissionVariants,
} from '@fontsource-utils/providers/submissions';

import { assertPackageLicense, writePackage } from './render/package.ts';
import { stage } from './storage.ts';

async function readSubmission(
	ctx: FontContext,
	directory: string,
	bytes?: Map<string, Uint8Array>,
) {
	let modified = 0;

	const root = resolve(directory);
	const id = basename(root);
	const document = async (name: string) => {
		const path = join(root, name);
		const file = await lstat(path);
		modified = Math.max(modified, file.mtimeMs);
		if (!file.isFile()) {
			throw new Error(`Expected regular file: ${path}`);
		}
		return readFile(path, 'utf8');
	};
	const metadata = parseSubmission(
		id,
		parseJson(await document('metadata.json')),
	);
	const license = normalizeText(await document('license.txt'));
	assertPackageLicense(
		{ id, provider: 'fontsource' },
		metadata.license.id,
		license,
	);
	const files = join(root, 'files');
	if (!(await lstat(files)).isDirectory()) {
		throw new Error(`Expected directory: ${files}`);
	}
	const paths: string[] = [];
	for (const entry of await readdir(files, {
		recursive: true,
		withFileTypes: true,
	})) {
		if (entry.isDirectory()) {
			continue;
		}
		const path = relative(root, join(entry.parentPath, entry.name)).replaceAll(
			'\\',
			'/',
		);
		if (!entry.isFile()) {
			throw new Error(`Expected regular font file: ${path}`);
		}
		paths.push(path);
	}
	const sources = await inspectSources(ctx, metadata, paths, async (path) => {
		const file = join(root, path);
		const content = await readFile(file);
		if (bytes) {
			bytes.set(sha256(content), content);
			modified = Math.max(modified, (await lstat(file)).mtimeMs);
		}
		return content;
	});
	const variants = submissionVariants(metadata, sources);
	const symbols = (await readdir(root)).includes('icons.codepoints')
		? {
				inputModes: submissionIcons(
					metadata,
					sources,
					await document('icons.codepoints'),
				).inputModes,
				catalogUrl: `/v1/registry/families/${id}/symbols`,
			}
		: undefined;
	return { metadata, license, modified, variants, sources, symbols };
}

function summary({
	metadata: { id },
	sources,
	variants,
}: Awaited<ReturnType<typeof readSubmission>>) {
	return {
		id,
		originals: sources.length,
		static:
			variants.static?.map(({ weight, style }) => `${weight} ${style}`) ?? [],
		variable:
			variants.variable?.map(({ axisKey, style }) => `${axisKey} ${style}`) ??
			[],
	};
}

export function verifySubmission(directory: string) {
	return withFontContext(async (ctx) =>
		summary(await readSubmission(ctx, directory)),
	);
}

export function buildSubmission(directory: string, out: string) {
	return stage(out, (temporary) =>
		withFontContext(async (ctx) => {
			const bytes = new Map<string, Uint8Array>();
			const submission = await readSubmission(ctx, directory, bytes);
			const { metadata, license, modified, variants, sources, symbols } =
				submission;
			const family = {
				id: metadata.id,
				symbols,
				family: metadata.family,
				displayName: metadata.displayName,
				provider: 'fontsource',
				classifications: metadata.classifications,
				license: { ...metadata.license, text: license },
				sourceModified: new Date(modified).toISOString().slice(0, 10),
				distribution: { ...variants, characters: { type: 'all' as const } },
				sources: sources.map(({ sha256, inspection: { axes } }) =>
					axes.length
						? { sha256, type: 'variable' as const, axes }
						: { sha256, type: 'static' as const },
				),
			};
			const {
				default: { languages, definitions },
			} = await import('@fontsource-utils/registry/submission-data');
			const subsets = selectDefinitions(
				{
					...family,
					languages: submissionLanguages(metadata, () =>
						createLanguageMatcher(languages)(sources),
					),
				},
				definitions,
			);
			for (const kind of packageKinds) {
				if (!variants[kind]?.length) {
					continue;
				}
				const plan = planFamily(family, subsets, kind, 'submission');
				const { fonts, faces } = await compileFamily(
					ctx,
					plan.compilation,
					bytes,
				);
				await writePackage(join(temporary, kind, metadata.id), {
					metadata: family,
					kind,
					manifest: packageOutput(family, planOutput(plan, faces)),
					fonts,
				});
			}
			return summary(submission);
		}),
	);
}
