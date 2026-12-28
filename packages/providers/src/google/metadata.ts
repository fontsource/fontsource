import { basename } from 'node:path';

import { UnicodeSet } from '@ayuhito/unicode-set';
import {
	axisRegistrySchema,
	type Family,
	type LanguageCatalog,
	languageCatalogSchema,
} from '@fontsource-utils/formats/family';

import type { GitSnapshot } from '../candidate.ts';
import { loadProtoType, parseProto } from '../protobuf.ts';
export interface GoogleFont {
	filename: string;
	weight: number;
	style: 'normal' | 'italic';
	copyright?: string;
}

type GoogleSampleText = NonNullable<Family['sampleText']>;

const SAMPLE_TEXT_FIELDS = [
	'masthead_full',
	'masthead_partial',
	'styles',
	'tester',
	'poster_sm',
	'poster_md',
	'poster_lg',
	'specimen_48',
	'specimen_36',
	'specimen_32',
	'specimen_21',
	'specimen_16',
] as const;

export type GoogleRawSampleText = Partial<
	Record<(typeof SAMPLE_TEXT_FIELDS)[number], string>
>;

export interface GoogleFamily {
	name: string;
	designer: string;
	license: string;
	category: string;
	dateAdded: string;
	fonts: GoogleFont[];
	subsets: string[];
	stroke?: string;
	classifications: string[];
	displayName?: string;
	project?: Family['project'];
	languages: string[];
	primaryLanguage?: string;
	primaryScript?: string;
	sampleText?: GoogleSampleText;
}

interface GoogleFamilyProto {
	name: string;
	designer: string;
	license: string;
	category: string[];
	date_added: string;
	fonts: Array<{
		style: string;
		weight: number;
		filename: string;
		copyright?: string;
	}>;
	subsets: string[];
	stroke?: string;
	classifications: string[];
	display_name?: string;
	minisite_url?: string;
	source?: { repository_url?: string; commit?: string };
	languages: string[];
	primary_language?: string;
	primary_script?: string;
	sample_text?: GoogleRawSampleText;
}

interface GoogleAxisProto {
	tag?: string;
	display_name?: string;
	description?: string;
	min_value?: number;
	max_value?: number;
	default_value?: number;
	precision?: number;
}

interface GoogleLanguageProto {
	id?: string;
	language?: string;
	script?: string;
	name?: string;
	preferred_name?: string;
	autonym?: string;
	exemplar_chars?: {
		base?: string;
		not_required?: string;
	};
	sample_text?: GoogleRawSampleText;
}

const familyProto = loadProtoType(
	'./proto/google-fonts.proto',
	'google.fonts_public.FamilyProto',
);
const axisProto = loadProtoType('./proto/google-axis.proto', 'AxisProto');
const languageProto = loadProtoType(
	'./proto/google-languages.proto',
	'google.languages_public.LanguageProto',
);

const normalizeSampleText = (
	value: GoogleRawSampleText | undefined,
): GoogleSampleText | undefined => {
	const short = value?.styles?.trim();
	const long = value?.tester?.trim();
	if (long && !short) {
		throw new Error('Google sample text tester requires styles text');
	}
	if (!short) {
		return undefined;
	}
	return { short, ...(long ? { long } : {}) };
};

// Exclude destinations, not families: a corrected upstream link can be used.
const excludedMinisites = new Set([
	'https://aayalolo.com/fonts/ga-maamli',
	'https://brygada1918.eu',
	'https://dy.github.io/wavefont/scripts',
	'https://etceteratype.co/grandstander',
	'https://fonts.google.com/icons',
	'https://jenskutilek.github.io/homecomputer-fonts/documentation/demo-sixtyfour.html',
	'https://jenskutilek.github.io/homecomputer-fonts/documentation/demo-workbench.html',
	'https://public-sans.digital.gov',
	'https://www.monotype.com/type-trends/peace-conflict',
	'https://www.sankofadisplay.com',
	'https://www.type-together.com/making-playpen-sans',
]);

const normalizeProject = (
	family: GoogleFamilyProto,
): GoogleFamily['project'] => {
	const repository = family.source?.repository_url;
	const revision = family.source?.commit?.trim();
	if (!repository) {
		return undefined;
	}
	const url = new URL(repository);
	if (url.protocol !== 'https:') {
		throw new Error(`Unsupported project URL ${repository}`);
	}
	const project: NonNullable<Family['project']> = {
		repository: url.href.replace(/\/$/, ''),
		...(revision ? { revision } : {}),
	};
	const minisite = family.minisite_url?.trim();
	if (!minisite || !/^https:\/\/[^/\\\s]/i.test(minisite)) {
		return project;
	}
	const site = URL.parse(minisite);
	if (site && !site.username && !site.password) {
		const destination = (site.origin + site.pathname).replace(/\/$/, '');
		if (
			destination !== project.repository &&
			!excludedMinisites.has(destination)
		) {
			project.homepage = site.href;
		}
	}
	return project;
};

export const parseGoogleFamily = (source: string): GoogleFamily => {
	const family = parseProto<GoogleFamilyProto>(familyProto, source);
	const category = family.category.at(-1);
	if (!category) {
		throw new Error('Missing Google category');
	}
	const sampleText = normalizeSampleText(family.sample_text);

	const fonts = family.fonts.map((font): GoogleFont => {
		const style = font.style;
		if (style !== 'normal' && style !== 'italic') {
			throw new Error(`Unsupported Google font style ${style}`);
		}
		return {
			filename: font.filename,
			weight: font.weight,
			style,
			...(font.copyright ? { copyright: font.copyright } : {}),
		};
	});
	if (fonts.length === 0) {
		throw new Error('Google family has no declared fonts');
	}

	const project = normalizeProject(family);

	return {
		name: family.name,
		designer: family.designer,
		license: family.license,
		category,
		dateAdded: family.date_added,
		fonts,
		subsets: family.subsets,
		...(family.stroke ? { stroke: family.stroke } : {}),
		classifications: family.classifications ?? [],
		...(family.display_name ? { displayName: family.display_name } : {}),
		...(project ? { project } : {}),
		languages: family.languages,
		...(family.primary_language
			? { primaryLanguage: family.primary_language }
			: {}),
		...(family.primary_script ? { primaryScript: family.primary_script } : {}),
		...(sampleText ? { sampleText } : {}),
	};
};

// Braces group grapheme sequences in Google exemplars. Font cmap support is
// determined by both their original and NFC-normalized component codepoints.
const withNFC = (text: string) => text + text.normalize('NFC');

const exemplarCodepoints = (value: string) =>
	new UnicodeSet(
		value
			.split(/\s+/u)
			.map((token) =>
				withNFC(token.length > 1 ? token.replace(/^\{+|\}+$/gu, '') : token),
			)
			.join(''),
	);

const sampleTextCodepoints = (value: GoogleRawSampleText | undefined) => {
	const text = SAMPLE_TEXT_FIELDS.map((field) => value?.[field]).join('\n');
	return new UnicodeSet(withNFC(text).replaceAll(/[\p{P}\p{Z}\s]/gu, ''));
};

export const parseGoogleLanguage = (source: string) =>
	parseProto<GoogleLanguageProto>(languageProto, source);

export const readGoogleLanguages = (snapshot: GitSnapshot): LanguageCatalog => {
	const paths = snapshot.paths.filter((path) =>
		/^lang\/Lib\/gflanguages\/data\/languages\/[^/]+\.textproto$/.test(path),
	);
	if (paths.length === 0) {
		throw new Error('No Google language metadata files found');
	}

	const catalog: Record<string, unknown> = {};
	for (const path of paths) {
		const language = parseGoogleLanguage(snapshot.read(path).toString('utf8'));
		const id = language.id ?? '';
		if (basename(path, '.textproto') !== id) {
			throw new Error(`Google language ID does not match ${path}`);
		}
		const sampleText = normalizeSampleText(language.sample_text);
		const base = language.exemplar_chars?.base;
		const ignored = exemplarCodepoints(
			language.exemplar_chars?.not_required ?? '',
		);
		const required = base
			? exemplarCodepoints(base)
			: sampleTextCodepoints(language.sample_text);
		const requiredCodepoints = [...required.difference(ignored)];
		catalog[id] = {
			language: language.language,
			script: language.script,
			name: language.name,
			...(language.preferred_name
				? { preferredName: language.preferred_name }
				: {}),
			...(language.autonym ? { autonym: language.autonym } : {}),
			...(sampleText ? { sampleText } : {}),
			...(requiredCodepoints.length > 0 ? { requiredCodepoints } : {}),
		};
	}

	return languageCatalogSchema.parse(catalog);
};

export interface GoogleFamilyDirectory {
	directory: string;
	family: GoogleFamily;
	files: ReadonlySet<string>;
}

export const readGoogleFamilies = (
	snapshot: GitSnapshot,
): Map<string, GoogleFamilyDirectory> => {
	const filesByDirectory = new Map<string, Set<string>>();
	for (const path of snapshot.paths) {
		const match = path.match(/^(ofl|apache|ufl)\/([^/]+)\//);
		if (!match?.[2]) {
			continue;
		}
		const directory = `${match[1]}/${match[2]}`;
		const files = filesByDirectory.get(directory) ?? new Set<string>();
		files.add(path);
		filesByDirectory.set(directory, files);
	}

	const families = new Map<string, GoogleFamilyDirectory>();
	for (const [directory, files] of filesByDirectory) {
		if (directory.endsWith('_todelist')) {
			continue;
		}
		const path = `${directory}/METADATA.pb`;
		if (!files.has(path)) {
			continue;
		}
		let family: GoogleFamily;
		try {
			family = parseGoogleFamily(snapshot.read(path).toString('utf8'));
		} catch (cause) {
			throw new Error(
				`Failed to parse google/fonts@${snapshot.revision}:${path}`,
				{ cause },
			);
		}
		const id = family.name.toLowerCase().replace(/\s+/g, '-');
		const previous = families.get(id);
		if (previous && previous.directory !== directory) {
			throw new Error(
				`Duplicate normalized family ID ${id}: ${previous.directory} and ${directory}`,
			);
		}
		families.set(id, { directory, family, files });
	}
	return families;
};

export const readGoogleAxes = (snapshot: GitSnapshot) => {
	const axisPaths = snapshot.paths.filter((path) =>
		/^axisregistry\/Lib\/axisregistry\/data\/[^/]+\.textproto$/.test(path),
	);
	if (axisPaths.length === 0) {
		throw new Error('No Google axis registry files found');
	}
	const registry: Record<string, unknown> = {};
	for (const path of axisPaths) {
		const axis = parseProto<GoogleAxisProto>(
			axisProto,
			snapshot.read(path).toString('utf8'),
		);
		const tag = axis.tag ?? '';
		registry[tag] = {
			name: axis.display_name,
			description: axis.description,
			min: axis.min_value,
			max: axis.max_value,
			default: axis.default_value,
			precision: axis.precision,
		};
	}
	return axisRegistrySchema.parse(registry);
};
