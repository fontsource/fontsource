import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { type FontContext, withFontContext } from '@fontsource-utils/core';
import { consola } from 'consola';

import { familySchema, type SourceFamily } from '../families/schema.ts';
import {
	inspectSources,
	parseSubmission,
	submissionIcons,
} from '../families/submissions.ts';
import {
	deprecateMissing,
	syncDistribution,
	writeFamilyRecord,
} from '../families/sync.ts';
import type { GitSnapshot } from '../git.ts';
import type { createLanguageMatcher } from '../languages.ts';
import { compareStrings, normalizeText, sha256, writeJson } from '../shared.ts';

const FONT_FILES_REPOSITORY = 'fontsource/font-files';
const logger = consola.withTag('registry');

const DOCUMENTS = ['article.en-US.md', 'description.en-US.md'] as const;

interface FontFilesFamily {
	directory: string;
	files: ReadonlySet<string>;
	metadata: SourceFamily;
}

const readFamilies = (snapshot: GitSnapshot): FontFilesFamily[] => {
	const filesByDirectory = new Map<string, Set<string>>();
	for (const path of snapshot.paths) {
		const match = path.match(/^sources\/([^/]+)\//);
		if (!match?.[1]) {
			continue;
		}
		const directory = `sources/${match[1]}`;
		const files = filesByDirectory.get(directory) ?? new Set<string>();
		files.add(path);
		filesByDirectory.set(directory, files);
	}

	const families: FontFilesFamily[] = [];
	for (const [directory, files] of filesByDirectory) {
		const metadataPath = `${directory}/metadata.json`;
		if (!files.has(metadataPath)) {
			throw new Error(`${directory} is missing metadata.json`);
		}
		const metadata = parseSubmission(
			directory.slice('sources/'.length),
			JSON.parse(snapshot.read(metadataPath).toString('utf8')),
		);
		families.push({ directory, files, metadata });
	}
	return families.toSorted((left, right) =>
		compareStrings(left.metadata.id, right.metadata.id),
	);
};

const writeFamily = async (
	snapshot: GitSnapshot,
	source: FontFilesFamily,
	root: string,
	ctx: FontContext,
	matchLanguages: ReturnType<typeof createLanguageMatcher>,
	onHold?: (message: string) => void,
): Promise<void> => {
	const { directory, files, metadata: sourceMetadata } = source;
	const { sourceFiles: _files, ...sourceMetadataWithoutFiles } = sourceMetadata;
	const licensePath = `${directory}/license.txt`;
	if (!files.has(licensePath)) {
		throw new Error(`${directory} is missing license.txt`);
	}
	const actualPaths = Array.from(files)
		.filter((path) => path.startsWith(`${directory}/files/`))
		.map((path) => path.slice(directory.length + 1));
	const sources = await inspectSources(
		ctx,
		sourceMetadata,
		actualPaths,
		(path) => snapshot.read(`${directory}/${path}`),
	);
	const path = `${directory}/icons.codepoints`;
	const contents = files.has(path) ? snapshot.read(path) : undefined;
	const icons = contents
		? {
				...submissionIcons(sourceMetadata, sources, contents.toString('utf8')),
				source: {
					path,
					revision: snapshot.lastChanged(path).revision,
					sha256: sha256(contents),
				},
			}
		: undefined;
	const lastChanged = snapshot.lastChanged(directory);
	const languages = new Set(
		sourceMetadata.languages ?? matchLanguages(sources),
	);
	if (
		sourceMetadata.languages === undefined &&
		sourceMetadata.primaryLanguage
	) {
		languages.add(sourceMetadata.primaryLanguage);
	}
	const { id, primaryLanguage, ...sourceFields } = sourceMetadataWithoutFiles;
	const family = familySchema.parse({
		...sourceFields,
		primaryLanguage: languages.has(primaryLanguage ?? '')
			? primaryLanguage
			: undefined,
		status: 'active',
		provenance: {
			type: 'github',
			repository: FONT_FILES_REPOSITORY,
			revision: lastChanged.revision,
			directory,
		},
		sourceModified: lastChanged.date,
		tags: Array.from(new Set(sourceMetadata.tags)).toSorted(compareStrings),
		languages: [...languages].toSorted(compareStrings),
		sources,
	});
	const output = join(root, 'families', 'fontsource', id);
	const distribution = await syncDistribution(output, id, family, { onHold });
	if (!distribution) {
		return;
	}
	await writeFamilyRecord(output, family, distribution);
	const iconsPath = join(output, 'icons.json');
	if (icons) {
		await writeJson(iconsPath, icons);
	} else {
		await rm(iconsPath, { force: true });
	}

	await writeFile(
		join(output, 'license.txt'),
		normalizeText(snapshot.read(licensePath).toString('utf8')),
	);
	for (const document of DOCUMENTS) {
		const path = `${directory}/${document}`;
		if (files.has(path)) {
			await writeFile(
				join(output, document),
				normalizeText(snapshot.read(path).toString('utf8')),
			);
		} else {
			await rm(join(output, document), { force: true });
		}
	}
};

export const generateFontFiles = async (
	snapshot: GitSnapshot,
	root: string,
	previousFamilyIds: readonly string[],
	matchLanguages: ReturnType<typeof createLanguageMatcher>,
	googleFamilyIds: readonly string[],
	onHold?: (message: string) => void,
): Promise<string[]> => {
	const googleIds = new Set(googleFamilyIds);
	const families = readFamilies(snapshot).filter(
		(family) => !googleIds.has(family.metadata.id),
	);
	const previous = previousFamilyIds.filter((id) => !googleIds.has(id));
	const currentIds = new Set<string>();
	await withFontContext(async (ctx) => {
		for (const [index, family] of families.entries()) {
			await writeFamily(snapshot, family, root, ctx, matchLanguages, onHold);
			currentIds.add(family.metadata.id);
			const processed = index + 1;
			if (processed % 25 === 0 && processed < families.length) {
				logger.info(
					`Processed ${processed}/${families.length} Fontsource font families`,
				);
			}
		}
	});

	await deprecateMissing(root, 'fontsource', previous, currentIds);
	return [...new Set(previous).union(currentIds)].sort(compareStrings);
};
