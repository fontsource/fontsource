import { isDeepStrictEqual } from 'node:util';

import type { FontContext } from '@fontsource-utils/core';
import { compareStrings, sha256 } from '@fontsource-utils/formats/content';
import {
	familySchema,
	type SourceFamily,
} from '@fontsource-utils/formats/family';

import {
	type FamilyCandidate,
	type FamilyInput,
	type GitSnapshot,
	normalizeText,
} from './candidate.ts';
import type { createLanguageMatcher } from './languages.ts';
import {
	inspectSources,
	parseSubmission,
	submissionIcons,
	submissionLanguages,
} from './submissions.ts';

const FONT_FILES_REPOSITORY = 'fontsource/font-files';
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

function donationOnly(before: Buffer, after: Buffer) {
	const previous = JSON.parse(before.toString('utf8'));
	const current = JSON.parse(after.toString('utf8'));
	if (!previous.project?.donation && !current.project?.donation) {
		return false;
	}
	delete previous.project?.donation;
	delete current.project?.donation;
	return isDeepStrictEqual(previous, current);
}

const readFontFilesFamily = async (
	snapshot: GitSnapshot,
	source: FontFilesFamily,
	ctx: FontContext,
	matchLanguages: ReturnType<typeof createLanguageMatcher>,
): Promise<FamilyCandidate> => {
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
	// Editorial copy and donation links must not change the npm manifest date.
	const lastChanged = snapshot.lastChanged(
		directory,
		[`${directory}/description.en-US.md`, `${directory}/article.en-US.md`],
		{ file: `${directory}/metadata.json`, unchanged: donationOnly },
	);
	const languages = submissionLanguages(sourceMetadata, () =>
		matchLanguages(sources),
	);
	const { id, primaryLanguage, ...sourceFields } = sourceMetadataWithoutFiles;
	const family = familySchema.parse({
		...sourceFields,
		primaryLanguage: languages.includes(primaryLanguage ?? '')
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
		languages,
		sources,
	});
	function document(name: string) {
		const path = `${directory}/${name}`;
		return files.has(path)
			? normalizeText(snapshot.read(path).toString('utf8'))
			: undefined;
	}
	return {
		id,
		family,
		icons,
		license: normalizeText(snapshot.read(licensePath).toString('utf8')),
		description: document('description.en-US.md'),
		article: document('article.en-US.md'),
	};
};

export function readFontFiles(
	snapshot: GitSnapshot,
	matchLanguages: ReturnType<typeof createLanguageMatcher>,
): FamilyInput[] {
	return readFamilies(snapshot).map((source) => ({
		id: source.metadata.id,
		inspect: (ctx) =>
			readFontFilesFamily(snapshot, source, ctx, matchLanguages),
	}));
}
