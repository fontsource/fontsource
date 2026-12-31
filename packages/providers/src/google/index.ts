import { basename } from 'node:path';

import type { FontContext } from '@fontsource-utils/core';
import { compareStrings } from '@fontsource-utils/formats/content';
import {
	type Family,
	type FamilySource,
	familySchema,
	type LanguageCatalog,
	type Taxonomy,
} from '@fontsource-utils/formats/family';
import type { GitSnapshot } from '@fontsource-utils/git';
import TurndownService from 'turndown';

import {
	type FamilyCandidate,
	type FamilyInput,
	normalizeText,
} from '../families.ts';
import { createLanguageMatcher } from '../languages.ts';
import { inspectSource } from '../source.ts';
import { googleCharacters } from './characters.ts';
import {
	type GoogleFamilyDirectory,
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
	'canvas',
]);
turndown.remove((node) => node.nodeName.toLowerCase() === 'svg');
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
	const variants = new Map<string, FamilySource['variant']>();

	for (const font of family.fonts) {
		if (basename(font.filename) !== font.filename) {
			throw new Error(`${id} declares non-root font path ${font.filename}`);
		}
		const path = `${directory}/${font.filename}`;
		if (!files.has(path)) {
			throw new Error(`${id} is missing declared source ${path}`);
		}
		variants.set(path, { weight: font.weight, style: font.style });
	}

	for (const path of files) {
		if (path.startsWith(`${directory}/static/`) && path.endsWith('.ttf')) {
			variants.set(path, undefined);
		}
	}

	const sources: Family['sources'] = [];

	// Keep inspection sequential: a single source face can already be memory-heavy.
	for (const [path, variant] of [...variants].sort(([a], [b]) =>
		compareStrings(a, b),
	)) {
		sources.push(await inspectSource(ctx, path, snapshot.read(path), variant));
	}

	return sources;
};

// Weight and style come from the target. Only store differences from the source.
function axisPins(
	sources: Family['sources'],
	axisDefault: GoogleFamilyDirectory['axisDefault'],
) {
	const pins: Record<string, number> = {};
	for (const { path, inspection } of sources) {
		for (const { tag, min, max, default: origin } of inspection.axes) {
			const value = axisDefault(tag);
			if (
				value === undefined ||
				tag === 'wght' ||
				tag === 'ital' ||
				tag === 'slnt'
			) {
				continue;
			}
			if (!(min <= value && value <= max)) {
				throw new Error(`${path}: invalid Google ${tag} default ${value}`);
			}
			if (value !== origin) {
				pins[tag] = value;
			}
		}
	}
	return Object.keys(pins).length ? pins : undefined;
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
		axisDefaults: axisPins(sources, source.axisDefault),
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
	const families = readGoogleFamilies(snapshot, axes);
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
				),
		})),
	};
}
