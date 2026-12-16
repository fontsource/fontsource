import { join } from 'node:path';

import { listStats } from '@fontsource-utils/api';
import { algoliasearch } from 'algoliasearch';
import fastq from 'fastq';
import { z } from 'zod';

import {
	FONT_CATEGORIES,
	FONT_STYLES,
	FONT_TYPES,
} from '../../api/shared/catalog.ts';
import {
	type PublishedPackages,
	PublishedPackagesSchema,
} from '../../api/shared/published-packages.ts';
import { readPublishedOutput } from './published.ts';
import {
	familyTagsSchema,
	languageCatalogSchema,
	type Family as RegistryFamily,
	taxonomySchema,
} from './schema.ts';
import { compareStrings, readJson } from './shared.ts';
import { listFamilyKeys } from './validator.ts';

// V5 search fields differ from the public API projection (e.g. slab-serif).
const legacyMetadataSchema = z.object({
	family: z.string().min(1),
	subsets: z.array(z.string()).min(1),
	weights: z.array(z.number()).min(1),
	styles: z.array(z.enum(FONT_STYLES)).min(1),
	category: z.string().min(1),
	defSubset: z.string().min(1),
	lastModified: z.iso.date(),
});
type SearchFields = z.infer<typeof legacyMetadataSchema>;

// This same file feeds the legacy API. Validate its fields before projecting
// only the search fields into Algolia.
const axis = z.object({
	min: z.string(),
	max: z.string(),
	default: z.string(),
	step: z.string(),
});
export const legacyCatalogSchema = z
	.record(
		z.string(),
		legacyMetadataSchema.extend({
			id: z.string().min(1),
			category: z.enum([...FONT_CATEGORIES, 'slab-serif']),
			type: z.enum(FONT_TYPES),
			license: z.object({
				type: z.string(),
				url: z.string(),
				attribution: z.string(),
			}),
			source: z.string(),
			version: z.string(),
			npmVersion: z.string().optional(),
			variable: z.union([z.literal(false), z.record(z.string(), axis)]),
			unicodeRange: z.record(z.string(), z.string()),
		}),
	)
	.refine(
		(catalog) =>
			Object.keys(catalog).length > 0 &&
			Object.entries(catalog).every(([id, family]) => family.id === id),
		'Empty or inconsistent legacy catalog',
	)
	.transform((catalog) =>
		z.record(z.string(), legacyMetadataSchema).parse(catalog),
	);

type Family = Pick<
	RegistryFamily,
	| 'family'
	| 'displayName'
	| 'designer'
	| 'classifications'
	| 'tags'
	| 'languages'
	| 'primaryLanguage'
	| 'primaryScript'
	| 'previewSubset'
	| 'sampleText'
	| 'previewContext'
>;

interface Taxonomy {
	classifications: Record<string, { label: string }>;
	tags: Record<string, { label: string }>;
}

interface Registry {
	families: Map<string, Family>;
	languages: Record<string, { script: string; sampleText?: { short: string } }>;
	taxonomy: Taxonomy;
	legacy: Record<string, SearchFields>;
}

async function readRegistry(metadata: string): Promise<Registry> {
	const directory = join(import.meta.dirname, '../data');
	const families = new Map<string, Family>();

	const reads = fastq.promise(async (key: string) => {
		const family = (await readJson(
			join(directory, 'families', key, 'family.json'),
		)) as Family;
		families.set(key.split('/')[1], family);
	}, 16);
	const keys = await listFamilyKeys(directory);
	await Promise.all(keys.map((key) => reads.push(key)));
	if (!families.size) {
		throw new Error('Registry contains no families');
	}

	const tags = familyTagsSchema.parse(
		await readJson(join(directory, 'family-tags.json')),
	);
	for (const [tag, ids] of Object.entries(tags)) {
		for (const id of ids) {
			families.get(id)?.tags.push(tag);
		}
	}

	return {
		families,
		legacy: legacyCatalogSchema.parse(
			await readJson(join(metadata, 'fontsource.json')),
		),
		languages: languageCatalogSchema.parse(
			await readJson(join(directory, 'languages.json')),
		),
		taxonomy: taxonomySchema.parse(
			await readJson(join(directory, 'taxonomy.json')),
		),
	};
}

// Match the catalog's language order, not the provider's membership order.
function previewLanguage(family: Family, languages: Registry['languages']) {
	const { primaryLanguage, primaryScript } = family;
	if (primaryLanguage && languages[primaryLanguage]?.sampleText) {
		return primaryLanguage;
	}
	if (!primaryScript || primaryScript === 'Latn') {
		return;
	}

	const hasScriptSample = (id: string) => {
		const language = languages[id];
		return language?.script === primaryScript && Boolean(language.sampleText);
	};
	if (family.languages.length) {
		return family.languages.filter(hasScriptSample).sort()[0];
	}

	// Without membership, only an unambiguous sample is safe.
	const candidates = Object.keys(languages).filter(hasScriptSample);
	return candidates.length === 1 ? candidates[0] : undefined;
}

function catalogPreview(family: Family, languages: Registry['languages']) {
	const { sampleText, previewSubset, previewContext } = family;

	// Prefer a curated sample or subset over a language recommendation.
	const primaryLanguage =
		sampleText || previewSubset
			? undefined
			: previewLanguage(family, languages);
	if (!sampleText && !previewSubset && !previewContext && !primaryLanguage) {
		return;
	}
	return {
		sampleText: sampleText && { short: sampleText.short },
		previewSubset,
		previewContext,
		primaryLanguage,
	};
}

// Include both ends of a variable range, even when they fall between CSS steps.
const STANDARD_WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900];

function weightFacets(weight: number | string) {
	if (typeof weight === 'number') {
		return [weight];
	}

	const [min, max = min] = weight.split(' ').map(Number);
	return [min, max, ...STANDARD_WEIGHTS.filter((w) => w >= min && w <= max)];
}

async function manifestFields(
	id: string,
	kind: keyof PublishedPackages[string],
	version: string,
	family?: Family,
): Promise<SearchFields> {
	const { manifest, metadata } = await readPublishedOutput(id, kind, version);
	const classification = family?.classifications.find(
		(value) => value !== 'symbols',
	);

	return {
		family: manifest.family,
		subsets: metadata.subsets,
		weights: metadata.weights.flatMap(weightFacets),
		styles: metadata.styles.map((style) =>
			style === 'normal' ? 'normal' : 'italic',
		),
		category:
			classification === 'slab-serif'
				? 'serif'
				: (classification ?? metadata.category),
		defSubset: metadata.defaultSubset,
		lastModified: manifest.sourceModified,
	};
}

async function publishedFields(
	id: string,
	versions: PublishedPackages[string],
	registry: Registry,
): Promise<SearchFields> {
	// Static comes first: its default subset wins when both scopes are published.
	const scopes = (['static', 'variable'] as const).flatMap((kind) => {
		const version = versions[kind];
		if (!version) {
			return [];
		}
		return [{ kind, version, legacy: Number(version.split('.')[0]) < 6 }];
	});

	const legacy = registry.legacy[id];
	if (!legacy && scopes.some((scope) => scope.legacy)) {
		throw new Error(`Missing legacy metadata for ${id}`);
	}

	// Preserve V5 names and facet ordering until at least one scope has a manifest.
	if (scopes.every((scope) => scope.legacy)) {
		return legacy;
	}

	const family = registry.families.get(id);
	const packages = await Promise.all(
		scopes.map((scope) =>
			scope.legacy
				? legacy
				: manifestFields(id, scope.kind, scope.version, family),
		),
	);

	// Facets describe the union of both packages, not valid file combinations.
	return {
		...packages[0],
		family: family?.family ?? packages[0].family,
		subsets: [...new Set(packages.flatMap((pkg) => pkg.subsets))].sort(),
		weights: [...new Set(packages.flatMap((pkg) => pkg.weights))].sort(
			(a, b) => a - b,
		),
		styles: [...new Set(packages.flatMap((pkg) => pkg.styles))].sort(),
		lastModified: packages
			.map((pkg) => pkg.lastModified)
			.sort((a, b) => compareStrings(b, a))[0],
	};
}

export async function projectPublishedRecord(
	id: string,
	versions: PublishedPackages[string],
	registry: Registry,
	downloadMonth: number,
	randomIndex: number,
) {
	const { lastModified, ...metadata } = await publishedFields(
		id,
		versions,
		registry,
	);
	const family = registry.families.get(id);
	const classifications = family?.classifications ?? [];
	const preview = family && catalogPreview(family, registry.languages);
	const tags = [...new Set(family?.tags)].sort();

	return {
		objectID: id,
		...(preview && { preview }),
		...metadata,
		variable: Boolean(versions.variable),
		lastModified: Math.floor(new Date(lastModified).getTime() / 1000),
		downloadMonth,
		randomIndex,
		classifications,
		tags,
		languageIds: family?.languages ?? [],
		displayName: family?.displayName ?? family?.family ?? metadata.family,
		designer: family?.designer ?? '',
		classificationLabels: classifications.map(
			(id) => registry.taxonomy.classifications[id].label,
		),
		tagLabels: tags.map((id) => registry.taxonomy.tags[id].label),
	};
}

async function searchRecords(metadata: string) {
	const registry = await readRegistry(metadata);
	const published = PublishedPackagesSchema.parse(
		await readJson(join(metadata, 'published.json')),
	);
	const ids = Object.keys(published);
	const missing = ids.filter((id) => !registry.families.has(id));
	if (missing.length) {
		console.warn(
			`Registry missing ${missing.length} legacy families; retaining with empty new facets: ${missing.join(', ')}`,
		);
	}

	const data = await listStats({
		parseAs: 'json',
		signal: AbortSignal.timeout(30_000),
		fetch: async (input) => {
			const response = await fetch(input);
			if (!response.ok) {
				throw new Error(`Failed to fetch stats: ${response.status}`);
			}
			return response;
		},
	});

	const stats = z
		.record(
			z.string(),
			z.object({
				total: z.object({ npmDownloadMonthly: z.number().int().nonnegative() }),
			}),
		)
		.parse(data);
	if (!Object.keys(stats).length) {
		throw new Error('Empty download statistics');
	}

	const queue = fastq.promise(async (index: number) => {
		const id = ids[index];
		const downloads = stats[id]?.total.npmDownloadMonthly ?? 0;

		return projectPublishedRecord(
			id,
			published[id],
			registry,
			downloads,
			index,
		);
	}, 8);
	return Promise.all(ids.map((_, index) => queue.push(index)));
}

if (import.meta.main) {
	const [input, path] = process.argv.slice(2);
	if (input === '--publish') {
		const key = process.env.ALGOLIA_ADMIN_KEY;
		if (!key) {
			throw new Error('ALGOLIA_ADMIN_KEY is required');
		}

		const records = (await readJson(path)) as Awaited<
			ReturnType<typeof searchRecords>
		>;
		if (!records.length) {
			throw new Error('Refusing to publish an empty index');
		}

		// Randomize ranking only at publication so dry runs stay reproducible.
		for (let i = records.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[records[i].randomIndex, records[j].randomIndex] = [
				records[j].randomIndex,
				records[i].randomIndex,
			];
		}

		await algoliasearch('WNATE69PVR', key).replaceAllObjects({
			indexName: 'prod_NAME',
			objects: records,
		});
		console.log(`Indexed ${records.length} families`);
	} else {
		console.log(JSON.stringify(await searchRecords(input)));
	}
}
