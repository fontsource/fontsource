import { lstat, readdir, readFile } from 'node:fs/promises';
import { basename, join, relative, resolve } from 'node:path';

import { type FontContext, withFontContext } from '@fontsource-utils/core';
import {
	createLanguageMatcher,
	inspectSources,
	normalizeText,
	parseSubmission,
	submissionIcons,
	submissionVariants,
} from '@fontsource-utils/providers/submissions';
import {
	compileFamily,
	planFamily,
	requiredDefinitions,
	withLegacyImports,
} from '@fontsource-utils/registry/family';

import {
	assertPackageLicense,
	digest,
	writePackage,
} from './render/package.ts';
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
		JSON.parse(await document('metadata.json')),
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
			bytes.set(digest(content), content);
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

export function verifySubmission(directory: string) {
	return withFontContext(async (ctx) => {
		const {
			metadata: { id },
			sources,
			variants,
		} = await readSubmission(ctx, directory);
		return {
			id,
			originals: sources.length,
			static:
				variants.static?.map(({ weight, style }) => `${weight} ${style}`) ?? [],
			variable:
				variants.variable?.map(({ axisKey, style }) => `${axisKey} ${style}`) ??
				[],
		};
	});
}

export function buildSubmission(directory: string, out: string) {
	return stage(out, (temporary) =>
		withFontContext(async (ctx) => {
			const bytes = new Map<string, Uint8Array>();
			const { metadata, license, modified, variants, sources, symbols } =
				await readSubmission(ctx, directory, bytes);
			const family = {
				id: metadata.id,
				symbols,
				family: metadata.family,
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
			const selected = requiredDefinitions({
				...family,
				languages:
					metadata.languages ?? createLanguageMatcher(languages)(sources),
			});
			const subsets = Object.fromEntries(
				[...selected].map((id) => [id, definitions[id]]),
			);
			for (const kind of ['static', 'variable'] as const) {
				if (!variants[kind]?.length) {
					continue;
				}
				const variable = kind === 'variable';
				const result = await compileFamily(
					ctx,
					planFamily(family, subsets, kind),
					bytes,
				);
				await writePackage(
					join(temporary, kind, metadata.id),
					family,
					symbols
						? {
								fonts: result.fonts,
								faces: result.faces,
								entrypoints: withLegacyImports(
									metadata.id,
									kind,
									result.entrypoints,
								),
							}
						: result,
					variable,
				);
			}
		}),
	);
}
