import { basename } from 'node:path';

import type { FontContext } from '@fontsource-utils/core';
import { compareStrings } from '@fontsource-utils/formats/content';
import {
	type Family,
	familySchema,
	type LanguageCatalog,
	type Taxonomy,
} from '@fontsource-utils/formats/family';
import TurndownService from 'turndown';

import {
	type FamilyCandidate,
	type FamilyInput,
	type GitSnapshot,
	normalizeText,
} from '../candidate.ts';
import { createLanguageMatcher } from '../languages.ts';
import { inspectSource } from '../source.ts';
import { googleCharacters } from './characters.ts';
import {
	type GoogleFamilyDirectory,
	type GoogleFont,
	readGoogleAxes,
	readGoogleFamilies,
	readGoogleLanguages,
} from './metadata.ts';
import { normalizeGoogleClassifications, readGoogleTags } from './taxonomy.ts';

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
): Promise<Family['sources']> => {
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

	// Keep inspection sequential: a single source face can already be memory-heavy.
	for (const path of Array.from(sourcePaths).toSorted(compareStrings)) {
		const contents = snapshot.read(path);
		const declared = declaredVariants.get(path);
		sources.push(
			await inspectSource(
				ctx,
				path,
				contents,
				declared
					? { weight: declared.weight, style: declared.style }
					: undefined,
			),
		);
	}

	return sources;
};

// Google serves the registry position (or the family override), not necessarily
// the source font's design-space origin. Only persist a pin when it changes a face.
function defaultOpticalSize(
	sources: Family['sources'],
	value: number | undefined,
) {
	let pin: number | undefined;
	for (const { path, inspection } of sources) {
		const axis = inspection.axes.find(({ tag }) => tag === 'opsz');
		if (!axis) {
			continue;
		}
		if (value === undefined || !(axis.min <= value && value <= axis.max)) {
			throw new Error(`${path}: invalid Google opsz default ${value}`);
		}
		if (value !== axis.default) {
			pin = value;
		}
	}
	return pin;
}

interface SyncWarnings {
	variants: string[];
	subsets: string[];
}

const readFamily = async (
	snapshot: GitSnapshot,
	id: string,
	source: GoogleFamilyDirectory,
	ctx: FontContext,
	tags: readonly string[],
	languageCatalog: LanguageCatalog,
	matchLanguages: ReturnType<typeof createLanguageMatcher>,
	definitions: ReadonlySet<string>,
	warnings: SyncWarnings,
	registryOpticalSize: number | undefined,
): Promise<FamilyCandidate> => {
	const { directory, family: google, files } = source;
	const license = LICENSES[google.license];
	if (!license) {
		throw new Error(`${id} has unsupported license ${google.license}`);
	}
	const licensePath = license.filenames
		.map((filename) => `${directory}/${filename}`)
		.find((path) => files.has(path));

	const sources = await inspectFamilySources(snapshot, id, source, ctx);
	const detectedLanguages = google.languages.length
		? google.languages
		: matchLanguages(sources);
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
	function document(name: string) {
		const path = `${directory}/${name}`;
		return files.has(path)
			? htmlToMarkdown(snapshot.read(path).toString('utf8'))
			: undefined;
	}
	return {
		id,
		family,
		defaultOpticalSize: defaultOpticalSize(
			sources,
			google.opticalSizeOverride ?? registryOpticalSize,
		),
		license: licensePath
			? normalizeText(snapshot.read(licensePath).toString('utf8'))
			: undefined,
		description: document('DESCRIPTION.en_us.html'),
		article: document('article/ARTICLE.en_us.html'),
		selectCharacters: (characters) =>
			googleCharacters(
				id,
				google.subsets,
				definitions,
				characters,
				warnings.subsets,
			),
	};
};

export function readGoogle(
	snapshot: GitSnapshot,
	taxonomy: Taxonomy,
	definitions: ReadonlySet<string>,
) {
	const axes = readGoogleAxes(snapshot);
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

	const matchLanguages = createLanguageMatcher(languageCatalog);
	const warnings: SyncWarnings = { variants: [], subsets: [] };
	const entries = Array.from(families).toSorted(([left], [right]) =>
		compareStrings(left, right),
	);
	return {
		languageCatalog,
		matchLanguages,
		unknownLanguages,
		warnings,
		axes,
		families: entries.map<FamilyInput>(([id, family]) => ({
			id,
			inspect: (ctx: FontContext) =>
				readFamily(
					snapshot,
					id,
					family,
					ctx,
					tagsByFamily.get(family.family.name) ?? [],
					languageCatalog,
					matchLanguages,
					definitions,
					warnings,
					axes.opsz?.default,
				),
		})),
	};
}
