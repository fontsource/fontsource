import { ok as assert, deepStrictEqual, strictEqual } from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { UnicodeSet } from '@ayuhito/unicode-set';
import * as css from '@ayuhito/unicode-set/css';
import {
	axisRegistrySchema,
	deprecationRegistrySchema,
	type Family,
	type FamilyOverrides,
	familyDistributionSchema,
	familyIconsSchema,
	familyOverridesSchema,
	familySchema,
	familyTagsSchema,
	type LanguageCatalog,
	languageCatalogSchema,
	type SubsetDefinition,
	subsetDefinitionSchema,
	type Taxonomy,
	taxonomySchema,
	upstreamsSchema,
} from '@fontsource-utils/formats/family';
import type { RegistryFamilyDetail } from '@fontsource-utils/formats/views';
import { normalizeText } from '@fontsource-utils/providers/candidate';
import {
	assertSampleCoverage,
	assertScalars,
	sampleCodepoints,
} from '@fontsource-utils/providers/coverage';
import {
	resolveDistributionSources,
	selectPreviewSubset,
} from '@fontsource-utils/providers/distribution';
import { isGoogleSource } from '@fontsource-utils/providers/lifecycle';
import type { z } from 'zod';

import {
	listFamilyKeys,
	listFiles,
	listSubsetIds,
	parseFamilyKey,
	registryData,
} from '../data.ts';
import { canonicalJson, pathExists, sha256 } from '../shared.ts';

function assertSortedUnique(
	keys: readonly string[] | readonly number[],
	context: string,
) {
	for (let index = 1; index < keys.length; index++) {
		assert(
			keys[index - 1] < keys[index],
			`${context} must be sorted and unique`,
		);
	}
}

// Archive the exact bytes we validate. Other callers don't need to keep a second
// copy of every family and distribution after parsing.
async function registryFiles(root: string, retain: boolean) {
	const paths = new Set(await listFiles(root));
	const contents = retain ? new Map<string, Buffer>() : undefined;
	async function read(path: string) {
		assert(paths.has(path), `Missing registry file: ${join(root, path)}`);
		const cached = contents?.get(path);
		if (cached) {
			return cached;
		}
		const bytes = await readFile(join(root, path));
		contents?.set(path, bytes);
		return bytes;
	}
	async function json<Schema extends z.ZodType>(
		path: string,
		schema: Schema,
	): Promise<z.output<Schema>> {
		const text = (await read(path)).toString('utf8');
		const value = schema.parse(JSON.parse(text));
		strictEqual(
			text,
			canonicalJson(value),
			`${join(root, path)} is not canonical JSON`,
		);
		return value;
	}
	async function text(path: string) {
		return paths.has(path) ? (await read(path)).toString('utf8') : undefined;
	}
	return { root, paths, read, json, text };
}

type RegistryFiles = Awaited<ReturnType<typeof registryFiles>>;

function validateRanges(value: string, context: string) {
	const coverage = css.parse(value);
	// Parsing merges overlaps and reorders ranges. Stored coverage must already be canonical.
	assert(
		css.format(coverage) === value,
		`${context} ranges must be sorted, disjoint, and minimal`,
	);
	return coverage;
}

const validateFamily = async (
	files: RegistryFiles,
	key: string,
	subsets: ReadonlyMap<string, SubsetDefinition>,
	taxonomy: Taxonomy,
	languages: LanguageCatalog,
) => {
	const { provider, id } = parseFamilyKey(key);
	const directory = `families/${key}`;
	const family = await files.json(`${directory}/family.json`, familySchema);
	assertSortedUnique(family.classifications, `${id} classifications`);
	assertSortedUnique(family.tags, `${id} tags`);
	for (const tag of family.tags) {
		assert(taxonomy.tags[tag], `${id} references unknown tag ${tag}`);
	}
	assertSortedUnique(family.languages, `${id} languages`);
	for (const language of family.languages) {
		assert(
			languages[language],
			`${id} references unknown language ${language}`,
		);
	}
	if (family.primaryLanguage) {
		assert(
			languages[family.primaryLanguage],
			`${id} references unknown primary language ${family.primaryLanguage}`,
		);
		assert(
			family.languages.includes(family.primaryLanguage),
			`${id} primary language is not included in its languages`,
		);
	}
	assertSortedUnique(
		family.sources.map((file) => file.path),
		`${id} source files`,
	);
	const licenseText = (await files.read(`${directory}/license.txt`)).toString(
		'utf8',
	);
	assert(licenseText.trim(), `${id} license.txt is empty`);
	strictEqual(
		licenseText,
		normalizeText(licenseText),
		`${id} license.txt is not normalized`,
	);

	const sample = sampleCodepoints(family.sampleText);
	for (const source of family.sources) {
		const file = source.inspection;
		assertSortedUnique(file.colorTables, `${source.path} color tables`);
		assertSortedUnique(
			file.axes.map((axis) => axis.tag),
			`${source.path} axes`,
		);
		const coverage = validateRanges(file.unicodeRange, source.path);
		strictEqual(
			coverage.size,
			file.codepoints,
			`${source.path} codepoint count does not match its Unicode range`,
		);
		for (const [table, features] of Object.entries(file.features)) {
			assertSortedUnique(features, `${source.path} ${table} features`);
		}
		if (typeof file.weight !== 'number') {
			assert(
				file.weight.min <= file.weight.default &&
					file.weight.default <= file.weight.max,
				`${source.path} has an invalid weight range`,
			);
		}
		for (const axis of file.axes) {
			assert(
				axis.min <= axis.default && axis.default <= axis.max,
				`${source.path} has an invalid ${axis.tag} range`,
			);
		}
		assertSampleCoverage(id, source.path, sample, coverage);
	}

	const iconsPath = `${directory}/icons.json`;
	// A directory at this path isn't in the file list, but isn't absent either.
	const icons = (await pathExists(join(files.root, iconsPath)))
		? await files.json(iconsPath, familyIconsSchema)
		: undefined;
	if (icons) {
		assert(
			family.provenance.type === 'github',
			`${id} icon source repository is not defined by family provenance`,
		);
		assert(
			family.classifications.includes('symbols'),
			`${id} has icons but is not classified as symbols`,
		);
		assertSortedUnique(icons.inputModes, `${id} icon input modes`);
		assertSortedUnique(
			icons.icons.map(
				(icon) =>
					`${icon.name}\0${icon.codepoint.toString(16).padStart(6, '0')}`,
			),
			`${id} icons`,
		);
	}

	const distribution = await files.json(
		`${directory}/distribution.json`,
		familyDistributionSchema,
	);
	assertSortedUnique(
		(distribution.static ?? []).map(
			(variant) =>
				`${String(variant.weight).padStart(4, '0')}:${variant.style}`,
		),
		`${id} static variants`,
	);
	assertSortedUnique(
		(distribution.variable ?? []).map(
			(variant) => `${variant.axisKey.toLowerCase()}:${variant.style}`,
		),
		`${id} variable variants`,
	);
	if (distribution.characters !== 'all') {
		const {
			defaultSubset,
			slicing,
			subsets: publicSubsets,
		} = distribution.characters;
		assertSortedUnique(
			publicSubsets.map((subset) => subset.id),
			`${id} public subsets`,
		);
		assert(
			publicSubsets.some((subset) => subset.id === defaultSubset),
			`${id} default subset is not mapped`,
		);
		if (family.previewSubset) {
			assert(
				publicSubsets.some((subset) => subset.id === family.previewSubset),
				`${id} preview subset is not mapped`,
			);
		}
		for (const subset of publicSubsets) {
			const definition = subsets.get(subset.definition);
			assert(
				definition,
				`${id} references missing subset ${subset.definition}`,
			);
			assert(
				!definition.slices,
				`${id} named subset ${subset.definition} must not be sliced`,
			);
		}
		if (slicing) {
			assert(
				publicSubsets.some((subset) => subset.id === slicing.subset),
				`${id} slicing subset ${slicing.subset} is not mapped`,
			);
			const definition = subsets.get(slicing.definition);
			assert(
				definition,
				`${id} references missing slicing ${slicing.definition}`,
			);
			assert(
				definition.slices,
				`${id} slicing ${slicing.definition} must contain slices`,
			);
		}
	} else {
		assert(!family.previewSubset, `${id} cannot select a preview subset`);
	}
	return {
		provider,
		id,
		family,
		licenseText,
		icons,
		characters: distribution.characters,
		sources: resolveDistributionSources(distribution, family, id),
	};
};

const validateSubset = async (
	files: RegistryFiles,
	id: string,
): Promise<SubsetDefinition> => {
	const definition = await files.json(
		`subsets/${id}.json`,
		subsetDefinitionSchema,
	);
	const expected = validateRanges(definition.unicodeRange, id);
	assertScalars(expected, id);
	if (!definition.slices) {
		return definition;
	}
	assertSortedUnique(
		definition.slices.map((slice) => String(Number(slice.id)).padStart(8, '0')),
		`${id} slices`,
	);
	const slices = definition.slices.map((slice) =>
		validateRanges(slice.unicodeRange, `${id} slice ${slice.id}`),
	);
	const union = UnicodeSet.unionAll(slices);
	// CSS2 repeats sequence components (e.g. VS16) across emoji faces.
	if (definition.source.upstream !== 'googleFontsCss') {
		strictEqual(
			union.size,
			slices.reduce((sum, slice) => sum + slice.size, 0),
			`${id} slices overlap`,
		);
	}
	assert(union.equals(expected), `${id} slice union differs from its ranges`);
	return definition;
};

// A retired Google family can live under fontsource/ with its original provenance.
export function reviewedDonation(
	id: string,
	family: Family,
	override: FamilyOverrides[string]['donation'],
) {
	if (!override) {
		return isGoogleSource(family) ? undefined : family.project?.donation;
	}
	const { repository, ...link } = override;
	assert(isGoogleSource(family), `${id} donation belongs in font-files`);
	assert(
		repository === family.project?.repository,
		`${id} donation needs review for ${family.project?.repository}`,
	);
	return link;
}

export const validateRegistry = async (
	root = registryData,
	{ retainFiles = false } = {},
) => {
	const files = await registryFiles(root, retainFiles);
	await files.json('upstreams.json', upstreamsSchema);
	const familyKeys = await listFamilyKeys(root);
	const subsetIds = await listSubsetIds(root);
	const subsets = new Map(
		await Promise.all(
			subsetIds.map(
				async (id) => [id, await validateSubset(files, id)] as const,
			),
		),
	);
	const deprecations = await files.json(
		'deprecations.json',
		deprecationRegistrySchema,
	);
	const taxonomy = await files.json('taxonomy.json', taxonomySchema);
	const familyTags = await files.json('family-tags.json', familyTagsSchema);
	const familyOverrides = await files.json(
		'family-overrides.json',
		familyOverridesSchema,
	);
	const languages = await files.json('languages.json', languageCatalogSchema);
	for (const [id, language] of Object.entries(languages)) {
		assertSortedUnique(
			language.requiredCodepoints ?? [],
			`${id} required codepoints`,
		);
	}
	for (const tag of Object.keys(taxonomy.tags)) {
		const group = tag.split('/')[0] as string;
		assert(
			taxonomy.tagGroups[group],
			`${tag} references unknown group ${group}`,
		);
	}

	const families = await Promise.all(
		familyKeys.map((family) =>
			validateFamily(files, family, subsets, taxonomy, languages),
		),
	);
	for (const { id, family } of families) {
		deepStrictEqual(
			family.project?.donation,
			reviewedDonation(id, family, familyOverrides[id]?.donation),
			`${id} donation does not match its project`,
		);
	}
	const familiesById = new Map(families.map((family) => [family.id, family]));
	for (const [tag, ids] of Object.entries(familyTags)) {
		assert(taxonomy.tags[tag], `Curated family tag ${tag} does not exist`);
		assertSortedUnique(ids, `${tag} families`);
		for (const id of ids) {
			assert(familiesById.has(id), `${tag} references missing family ${id}`);
		}
	}
	for (const [id, override] of Object.entries(familyOverrides)) {
		const family = familiesById.get(id);
		assert(family, `Family override ${id} does not exist`);
		if (override.homepage !== undefined) {
			strictEqual(
				family.family.project?.homepage,
				override.homepage,
				`${id} homepage override is not applied`,
			);
		}
		if (override.languages !== undefined) {
			deepStrictEqual(
				family.family.languages,
				override.languages,
				`${id} language override is not applied`,
			);
		}
		if (override.sampleText !== undefined) {
			deepStrictEqual(
				family.family.sampleText,
				override.sampleText,
				`${id} sample text override is not applied`,
			);
		}
		if (override.previewContext !== undefined) {
			deepStrictEqual(
				family.family.previewContext,
				override.previewContext,
				`${id} preview context override is not applied`,
			);
		}
		if (override.previewSubset !== undefined) {
			strictEqual(
				family.family.previewSubset,
				selectPreviewSubset(family, override.previewSubset),
				`${id} preview subset override is not applied`,
			);
		}
	}
	const deprecationViews = new Map<
		string,
		NonNullable<RegistryFamilyDetail['deprecation']>
	>();
	for (const { id, family } of families) {
		if (family.status === 'deprecated') {
			deprecationViews.set(id, { retired: false, replacements: [] });
		}
	}
	for (const [id, entry] of Object.entries(deprecations)) {
		const family = familiesById.get(id);
		assert(family, `Deprecation source ${id} does not exist`);
		strictEqual(family.family.status, 'deprecated', `${id} must be deprecated`);
		const replacements = (entry.replacements ?? []).map((target) => {
			assert(id !== target, `${id} cannot replace itself`);
			const replacement = familiesById.get(target);
			assert(replacement, `Replacement target ${target} does not exist`);
			strictEqual(
				replacement.family.status,
				'active',
				`Replacement target ${target} must be active`,
			);
			return {
				id: target,
				family: replacement.family.displayName ?? replacement.family.family,
			};
		});
		deprecationViews.set(id, { retired: entry.retired ?? false, replacements });
	}
	const axes = await files.json('axes.json', axisRegistrySchema);

	const allowed = new Set<string>([
		'upstreams.json',
		'axes.json',
		'languages.json',
		'deprecations.json',
		'taxonomy.json',
		'family-tags.json',
		'family-overrides.json',
		...subsetIds.map((id) => `subsets/${id}.json`),
	]);
	for (const [id, definition] of subsets) {
		if (
			definition.source.upstream === 'googleFontsCss' &&
			id.endsWith('-emoji')
		) {
			const path = `google-web/${id.slice(0, -'-emoji'.length)}.css`;
			strictEqual(
				sha256(await files.read(path)),
				definition.source.sha256,
				`${id} CSS snapshot differs`,
			);
			allowed.add(path);
		}
	}
	for (const family of familyKeys) {
		for (const filename of [
			'family.json',
			'icons.json',
			'license.txt',
			'distribution.json',
			'description.en-US.md',
			'article.en-US.md',
		]) {
			allowed.add(`families/${family}/${filename}`);
		}
	}
	for (const path of files.paths) {
		assert(allowed.has(path), `Unlisted or unsupported registry file: ${path}`);
	}
	return {
		files,
		families,
		subsets,
		axes,
		languages,
		taxonomy,
		familyTags,
		deprecations: deprecationViews,
	};
};
