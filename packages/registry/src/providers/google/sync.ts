import { appendFile, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

import { type FontContext, withFontContext } from '@fontsource-utils/core';
import { consola } from 'consola';
import TurndownService from 'turndown';

import {
	type Family,
	familySchema,
	type LanguageCatalog,
	type Taxonomy,
} from '../../families/schema.ts';
import { inspectSource } from '../../families/source.ts';
import {
	deprecateMissing,
	syncDistribution,
	writeFamilyRecord,
} from '../../families/sync.ts';
import type { GitSnapshot } from '../../git.ts';
import { createLanguageMatcher, type FontCoverage } from '../../languages.ts';
import {
	compareStrings,
	normalizeText,
	pathExists,
	readJsonIfExists,
	writeJson,
} from '../../shared.ts';
import { googleCharacters } from './characters.ts';
import {
	type GoogleFamilyDirectory,
	type GoogleFont,
	readGoogleAxes,
	readGoogleFamilies,
	readGoogleLanguages,
} from './metadata.ts';
import { normalizeGoogleClassifications, readGoogleTags } from './taxonomy.ts';

const logger = consola.withTag('registry');

const LICENSES: Record<
	string,
	{ id: string; url: string; filenames: string[] }
> = {
	APACHE2: {
		id: 'Apache-2.0',
		url: 'https://www.apache.org/licenses/LICENSE-2.0',
		filenames: ['LICENSE.txt'],
	},
	OFL: {
		id: 'OFL-1.1',
		url: 'https://openfontlicense.org/open-font-license-official-text/',
		filenames: ['OFL.txt'],
	},
	UFL: {
		id: 'UFL-1.0',
		url: 'https://ubuntu.com/legal/font-licence',
		filenames: ['UFL.txt', 'LICENCE.txt'],
	},
};

const DOCUMENTS = [
	['DESCRIPTION.en_us.html', 'description.en-US.md'],
	['article/ARTICLE.en_us.html', 'article.en-US.md'],
] as const;

const turndown = new TurndownService({
	bulletListMarker: '-',
	codeBlockStyle: 'fenced',
	headingStyle: 'atx',
});
turndown.remove([
	'script',
	'style',
	'iframe',
	'object',
	'embed',
	'img',
	'video',
	'audio',
	'source',
	'form',
	'input',
	'button',
	'svg',
	'canvas',
] as TurndownService.Filter);
turndown.addRule('safe-links', {
	filter: 'a',
	replacement: (content, node) => {
		const href = node.getAttribute('href');
		if (!href) {
			return content;
		}
		const url = URL.parse(href);
		return url?.protocol === 'http:' || url?.protocol === 'https:'
			? `[${content}](${url.toString()})`
			: content;
	},
});

const htmlToMarkdown = (html: string): string =>
	normalizeText(turndown.turndown(html));

const inspectFamilySources = async (
	snapshot: GitSnapshot,
	id: string,
	source: GoogleFamilyDirectory,
	ctx: FontContext,
	matchLanguages: ReturnType<typeof createLanguageMatcher>,
): Promise<{
	sources: Family['sources'];
	languages: string[];
}> => {
	const { directory, family, files } = source;
	const sourcePaths = new Set<string>();
	const declaredVariants = new Map<string, GoogleFont>();

	for (const font of family.fonts) {
		if (basename(font.filename) !== font.filename) {
			throw new Error(`${id} declares non-root font path ${font.filename}`);
		}
		const path = `${directory}/${font.filename}`;
		if (!files.has(path)) {
			throw new Error(`${id} is missing declared source ${path}`);
		}
		sourcePaths.add(path);
		declaredVariants.set(path, font);
	}

	for (const path of files) {
		if (path.startsWith(`${directory}/static/`) && path.endsWith('.ttf')) {
			sourcePaths.add(path);
		}
	}

	const sources: Family['sources'] = [];
	const coverage: FontCoverage[] = [];

	// Keep inspection sequential: a single source face can already be memory-heavy.
	for (const path of Array.from(sourcePaths).toSorted(compareStrings)) {
		const contents = snapshot.read(path);
		const declared = declaredVariants.get(path);
		const result = await inspectSource(
			ctx,
			path,
			contents,
			declared ? { weight: declared.weight, style: declared.style } : undefined,
		);
		sources.push(result.source);
		coverage.push(result.coverage);
	}

	return {
		sources,
		languages:
			family.languages.length > 0
				? [...family.languages].toSorted(compareStrings)
				: matchLanguages(coverage),
	};
};

interface SyncWarnings {
	variants: string[];
	subsets: string[];
}

const writeFamily = async (
	snapshot: GitSnapshot,
	id: string,
	source: GoogleFamilyDirectory,
	root: string,
	ctx: FontContext,
	tags: readonly string[],
	languageCatalog: LanguageCatalog,
	matchLanguages: ReturnType<typeof createLanguageMatcher>,
	isNew: boolean,
	definitions: ReadonlySet<string>,
	warnings: SyncWarnings,
): Promise<boolean> => {
	const { directory, family: google, files } = source;
	const license = LICENSES[google.license];
	if (!license) {
		throw new Error(`${id} has unsupported license ${google.license}`);
	}
	const licensePath = license.filenames
		.map((filename) => `${directory}/${filename}`)
		.find((path) => files.has(path));

	const { sources, languages: detectedLanguages } = await inspectFamilySources(
		snapshot,
		id,
		source,
		ctx,
		matchLanguages,
	);
	const languages = new Set(
		detectedLanguages.filter((language) => languageCatalog[language]),
	);
	if (google.primaryLanguage && languageCatalog[google.primaryLanguage]) {
		languages.add(google.primaryLanguage);
	}

	const copyrights = Array.from(
		new Set(
			google.fonts
				.map((font) => font.copyright?.trim())
				.filter((value): value is string => Boolean(value)),
		),
	).toSorted(compareStrings);
	const lastChanged = snapshot.lastChanged(directory);
	const family = familySchema.parse({
		family: google.name,
		status: 'active',
		provenance: {
			type: 'github',
			repository: 'google/fonts',
			revision: lastChanged.revision,
			directory,
		},
		displayName:
			google.displayName === google.name ? undefined : google.displayName,
		classifications: normalizeGoogleClassifications(google),
		tags,
		languages: [...languages].toSorted(compareStrings),
		primaryLanguage: languages.has(google.primaryLanguage ?? '')
			? google.primaryLanguage
			: undefined,
		primaryScript: google.primaryScript,
		sampleText: google.sampleText,
		designer: google.designer,
		dateAdded: google.dateAdded,
		sourceModified: lastChanged.date,
		license: {
			id: license.id,
			url: license.url,
			attribution: copyrights.length > 0 ? copyrights.join('\n') : undefined,
		},
		project: google.project,
		sources,
	});
	const output = join(root, 'families', 'google', id);
	// Check a provider takeover against the last accepted Fontsource record
	// before creating a second directory for the same public id.
	const previous = join(root, 'families', 'fontsource', id);
	const migrating = isNew && (await pathExists(join(previous, 'family.json')));
	const outputFamilyPath = join(output, 'family.json');
	const outputLicensePath = join(output, 'license.txt');
	if (!licensePath) {
		if (!(await pathExists(outputLicensePath))) {
			throw new Error(
				`${id} has no license file in google/fonts or reviewed registry fallback`,
			);
		}
		const previousFamily = familySchema.parse(
			await readJsonIfExists(outputFamilyPath),
		);
		if (previousFamily.license.id !== license.id) {
			throw new Error(
				`${id} license changed from ${previousFamily.license.id} to ${license.id}; review its fallback`,
			);
		}
	}
	const distribution = await syncDistribution(
		migrating ? previous : output,
		id,
		family,
		{
			selectCharacters: (characters) =>
				googleCharacters(
					id,
					google.subsets,
					definitions,
					characters,
					warnings.subsets,
				),
			onHold: (message) => warnings.variants.push(message),
		},
	);
	if (!distribution) {
		return false;
	}
	await writeFamilyRecord(output, family, distribution);
	if (licensePath) {
		await writeFile(
			outputLicensePath,
			normalizeText(snapshot.read(licensePath).toString('utf8')),
		);
	}

	for (const [sourcePath, outputName] of DOCUMENTS) {
		const path = `${directory}/${sourcePath}`;
		if (files.has(path)) {
			await writeFile(
				join(output, outputName),
				htmlToMarkdown(snapshot.read(path).toString('utf8')),
			);
		} else {
			await rm(join(output, outputName), { force: true });
		}
	}
	return true;
};

export const generateGoogle = async (
	snapshot: GitSnapshot,
	root: string,
	previousFamilyIds: readonly string[],
	taxonomy: Taxonomy,
	definitions: ReadonlySet<string>,
): Promise<{ ids: string[]; heldMigrations: string[] }> => {
	const families = readGoogleFamilies(snapshot);
	const tagsByFamily = readGoogleTags(snapshot, taxonomy);
	const languageCatalog = readGoogleLanguages(snapshot);
	const referencedLanguages = new Set(
		[...families.values()].flatMap(({ family }) => [
			...family.languages,
			...(family.primaryLanguage ? [family.primaryLanguage] : []),
		]),
	);
	const unknownLanguages = [...referencedLanguages]
		.filter((language) => !languageCatalog[language])
		.toSorted(compareStrings);
	if (unknownLanguages.length > 0) {
		logger.warn(
			`Ignoring ${unknownLanguages.length} stale Google language references: ${unknownLanguages.join(', ')}`,
		);
	}
	await writeJson(join(root, 'languages.json'), languageCatalog);

	const warnings: SyncWarnings = { variants: [], subsets: [] };
	const familyIds = new Set(previousFamilyIds);
	const heldMigrations: string[] = [];
	const matchLanguages = createLanguageMatcher(languageCatalog);
	const sortedFamilies = Array.from(families).toSorted(([left], [right]) =>
		compareStrings(left, right),
	);

	await withFontContext(async (ctx) => {
		for (const [index, [id, family]] of sortedFamilies.entries()) {
			const isNew = !familyIds.has(id);
			const accepted = await writeFamily(
				snapshot,
				id,
				family,
				root,
				ctx,
				tagsByFamily.get(family.family.name) ?? [],
				languageCatalog,
				matchLanguages,
				isNew,
				definitions,
				warnings,
			);
			if (accepted) {
				familyIds.add(id);
			} else if (isNew) {
				heldMigrations.push(id);
			}
			const processed = index + 1;
			if (processed % 100 === 0 && processed < sortedFamilies.length) {
				logger.info(
					`Processed ${processed}/${sortedFamilies.length} font families`,
				);
			}
		}
	});

	for (const [title, messages] of [
		['Google distribution reconciliation', warnings.variants],
		['Google subset reconciliation', warnings.subsets],
	] as const) {
		if (!messages.length) {
			continue;
		}
		const report = `${title}:\n${messages.map((message) => `- ${message}`).join('\n')}\n\n`;
		logger.warn(report);
		if (process.env.REGISTRY_SYNC_SUMMARY) {
			await appendFile(process.env.REGISTRY_SYNC_SUMMARY, report);
		}
	}

	await deprecateMissing(
		root,
		'google',
		previousFamilyIds,
		new Set(families.keys()),
	);
	await writeJson(join(root, 'axes.json'), readGoogleAxes(snapshot));
	return {
		ids: Array.from(familyIds).toSorted(compareStrings),
		heldMigrations,
	};
};
