import { join } from 'node:path';

import { algoliasearch } from 'algoliasearch';
import fastq from 'fastq';
import { z } from 'zod';

import { FONT_STYLES } from '../../api/shared/catalog.ts';
import {
	type PublishedPackageOutputSchema,
	type PublishedPackages,
	PublishedPackagesSchema,
} from '../../api/shared/published-packages.ts';
import {
	familyTagsSchema,
	languageCatalogSchema,
	type Family as RegistryFamily,
	taxonomySchema,
} from './schema.ts';
import { compareStrings, readJson, sha256 } from './shared.ts';
import { listFamilyKeys } from './validator.ts';

// V5 search fields differ from the public API projection (e.g. slab-serif).
const LegacyMetadata = z.object({
	family: z.string().min(1),
	subsets: z.array(z.string()).min(1),
	weights: z.array(z.number()).min(1),
	styles: z.array(z.enum(FONT_STYLES)).min(1),
	category: z.string().min(1),
	defSubset: z.string().min(1),
	lastModified: z.iso.date(),
});
type Metadata = z.infer<typeof LegacyMetadata> & { variable: boolean };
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
	languageIndexVersion: string;
	taxonomy: Taxonomy;
	legacy: Record<string, z.infer<typeof LegacyMetadata>>;
}

export function languageIndexVersion(
	families: ReadonlyMap<string, Pick<Family, 'languages'>>,
) {
	const membership = [...families]
		.sort(([a], [b]) => compareStrings(a, b))
		.map(([id, family]) => [id, [...family.languages].sort()]);
	return sha256(JSON.stringify(membership));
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
	await Promise.all(
		(await listFamilyKeys(directory)).map((key) => reads.push(key)),
	);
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
		legacy: z
			.record(z.string(), LegacyMetadata)
			.parse(await readJson(join(metadata, 'fontsource.json'))),
		languages: languageCatalogSchema.parse(
			await readJson(join(directory, 'languages.json')),
		),
		languageIndexVersion: languageIndexVersion(families),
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
	// A curated sample or subset takes precedence over a language recommendation.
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

export function projectRecord(
	id: string,
	metadata: Metadata,
	registry: Registry,
	downloadMonth: number,
	randomIndex: number,
) {
	const family = registry.families.get(id);
	const classifications = family?.classifications ?? [];
	const preview = family && catalogPreview(family, registry.languages);
	const tags = [...new Set(family?.tags)].sort();
	return {
		objectID: id,
		...(preview && { preview }),
		family: metadata.family,
		subsets: metadata.subsets,
		weights: metadata.weights,
		styles: metadata.styles,
		category: metadata.category,
		defSubset: metadata.defSubset,
		variable: metadata.variable,
		lastModified: Math.floor(new Date(metadata.lastModified).getTime() / 1000),
		downloadMonth,
		randomIndex,
		classifications,
		tags,
		languageIds: family?.languages ?? [],
		languageIndexVersion: registry.languageIndexVersion,
		displayName: family?.displayName ?? family?.family ?? metadata.family,
		designer: family?.designer ?? '',
		classificationLabels: classifications.map(
			(id) => registry.taxonomy.classifications[id].label,
		),
		tagLabels: tags.map((id) => registry.taxonomy.tags[id].label),
	};
}

// Search facets summarize available styles and weights, not a Cartesian list of files.
export async function projectPublishedRecord(
	id: string,
	versions: PublishedPackages[string],
	registry: Registry,
	downloadMonth: number,
	randomIndex: number,
) {
	// V5 has no manifest. Preserve its existing facets until that scope moves to V6.
	const legacy = registry.legacy[id];
	if (
		Object.values(versions).every(
			(version) => Number(version.split('.')[0]) < 6,
		)
	) {
		if (!legacy) {
			throw new Error(`Missing legacy metadata for ${id}`);
		}
		return projectRecord(
			id,
			{ ...legacy, variable: Boolean(versions.variable) },
			registry,
			downloadMonth,
			randomIndex,
		);
	}
	// Static comes first so its default subset remains the default for mixed scopes.
	const packages: z.infer<typeof LegacyMetadata>[] = await Promise.all(
		(['static', 'variable'] as const)
			.flatMap((kind) =>
				versions[kind] ? [{ kind, version: versions[kind] }] : [],
			)
			.map(async ({ kind, version }) => {
				if (Number(version.split('.')[0]) < 6) {
					if (!legacy) {
						throw new Error(`Missing legacy metadata for ${id}`);
					}
					return legacy;
				}
				const response = await fetch(
					`https://api.fontsource.org/v1/packages/${id}/${kind}/${version}`,
					{ signal: AbortSignal.timeout(30_000) },
				);
				if (!response.ok) {
					throw new Error(
						`Package output ${id}/${kind}@${version}: ${response.status}`,
					);
				}
				const { manifest, metadata } = (await response.json()) as z.infer<
					typeof PublishedPackageOutputSchema
				>;
				const characters = metadata.distribution.characters;
				const weights = manifest.faces.flatMap(({ weight }) => {
					if (typeof weight === 'number') {
						return [weight];
					}
					const [min, max = min] = weight.split(' ').map(Number);
					return [
						min,
						max,
						...Array.from({ length: 9 }, (_, i) => (i + 1) * 100).filter(
							(value) => value >= min && value <= max,
						),
					];
				});
				return {
					family: manifest.family,
					subsets: manifest.faces.map((face) => face.subset),
					weights,
					styles: manifest.faces.map((face) =>
						face.style === 'normal' ? 'normal' : 'italic',
					),
					defSubset:
						characters.type === 'all' ? 'full' : characters.defaultSubset,
					lastModified: manifest.sourceModified,
					category:
						registry.families
							.get(id)
							?.classifications.map((value) =>
								value === 'slab-serif' ? 'serif' : value,
							)
							.find((value) => value !== 'symbols') ??
						(metadata.symbols?.inputModes.includes('name-ligature')
							? 'icons'
							: 'other'),
				};
			}),
	);
	if (!packages.length) {
		throw new Error(`No published package for ${id}`);
	}
	// Search facets summarize both scopes; they do not describe valid file combinations.
	const metadata = {
		...packages[0],
		family: registry.families.get(id)?.family ?? packages[0].family,
		subsets: [...new Set(packages.flatMap((pkg) => pkg.subsets))].sort(),
		weights: [...new Set(packages.flatMap((pkg) => pkg.weights))].sort(
			(a, b) => a - b,
		),
		styles: [...new Set(packages.flatMap((pkg) => pkg.styles))].sort(),
		variable: Boolean(versions.variable),
		lastModified: packages
			.map((pkg) => pkg.lastModified)
			.sort((a, b) => compareStrings(b, a))[0],
	};
	return projectRecord(id, metadata, registry, downloadMonth, randomIndex);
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
	const response = await fetch('https://api.fontsource.org/v1/stats');
	if (!response.ok) {
		throw new Error(`Failed to fetch stats: ${response.status}`);
	}
	const stats = (await response.json()) as Record<
		string,
		{ total: { npmDownloadMonthly: number } }
	>;
	const queue = fastq.promise(async (index: number) => {
		const id = ids[index];
		const downloads = stats[id]?.total.npmDownloadMonthly ?? 0;
		if (!Number.isSafeInteger(downloads) || downloads < 0) {
			throw new Error(`Invalid monthly downloads for ${id}`);
		}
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
		const records = (await readJson(path)) as ReturnType<
			typeof projectRecord
		>[];
		if (!records.length) {
			throw new Error('Refusing to publish an empty index');
		}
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
