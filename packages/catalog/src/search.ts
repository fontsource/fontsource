import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { UnicodeSet } from '@ayuhito/unicode-set';
import * as css from '@ayuhito/unicode-set/css';
import { ApiError, listStats } from '@fontsource-utils/api';
import {
	buildVariableIndex,
	FONT_CATEGORIES,
	FONT_STYLES,
	FONT_TYPES,
} from '@fontsource-utils/formats/catalog';
import { compareStrings, sha256 } from '@fontsource-utils/formats/content';
import {
	familyTagsSchema,
	languageCatalogSchema,
	type Family as RegistryFamily,
	taxonomySchema,
} from '@fontsource-utils/formats/family';
import {
	PreparedArtifactSchema,
	packageViewKey,
	preparedArtifactPrefix,
} from '@fontsource-utils/formats/prepared-artifacts';
import {
	hasPackageManifest,
	PublicationIndexSchema,
	type PublishedPackages,
	packageAxes,
} from '@fontsource-utils/formats/published-packages';
import {
	publicAxes,
	RegistryAxesSchema,
	Sha256Schema,
} from '@fontsource-utils/formats/views';
import {
	listFamilyKeys,
	readJson,
	registryData,
	writeJson,
} from '@fontsource-utils/registry/data';
import { packageView } from '@fontsource-utils/registry/prepared-output';
import {
	readPublishedOutput,
	verifyPublishedOutput,
} from '@fontsource-utils/registry/published';
import {
	fetchRegistryInput,
	isTransientRegistryError,
} from '@fontsource-utils/registry-client';
import { logger } from '@fontsource-utils/telemetry/logger';
import { algoliasearch } from 'algoliasearch';
import fastq from 'fastq';
import { z } from 'zod';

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
			variableFamily: z.string().min(1).optional(),
			unicodeRange: z.record(z.string(), z.string()),
		}),
	)
	.refine(
		(catalog) =>
			Object.keys(catalog).length > 0 &&
			Object.entries(catalog).every(([id, family]) => family.id === id),
		'Empty or inconsistent legacy catalog',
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
	legacy: z.infer<typeof legacyCatalogSchema>;
	axes: z.infer<typeof RegistryAxesSchema>;
}

async function readRegistry(
	metadata: string,
	directory: string,
): Promise<Registry> {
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
		axes: RegistryAxesSchema.parse(
			await readJson(join(directory, 'axes.json')),
		),
		legacy: legacyCatalogSchema.parse(
			await readJson(join(metadata, 'legacy.json')),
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
		const preferred = new Intl.Locale(`und-${primaryScript}`).maximize()
			.language;
		const candidates = family.languages.filter(hasScriptSample);
		return (
			candidates.find((id) => id === `${preferred}_${primaryScript}`) ??
			candidates.sort()[0]
		);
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

type Output = Awaited<ReturnType<typeof readPublishedOutput>>;
function manifestFields(
	{ manifest, metadata }: Output,
	family?: Family,
): SearchFields {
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

function publishedFields(
	legacy: SearchFields | undefined,
	family: Family | undefined,
	scopes: (Output | undefined)[],
): SearchFields {
	const packages = scopes.map((output) => {
		if (output) {
			return manifestFields(output, family);
		}
		if (!legacy) {
			throw new Error('Missing legacy metadata');
		}
		return legacyMetadataSchema.parse(legacy);
	});
	if (scopes.every((output) => !output)) {
		return packages[0];
	}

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

// Exact output responses (including cached ones) deliberately omit the
// original license URL and source version. Follow the same immutable npm pin.
async function pinnedPackage(
	id: string,
	kind: Output['kind'],
	version: string,
	expected?: Output,
) {
	const name = `@fontsource${kind === 'variable' ? '-variable' : ''}/${id}`;
	const response = await fetchRegistryInput(
		new URL(`https://registry.npmjs.org/${name}/${version}`),
	);
	if (!response.ok) {
		throw new Error(`Missing descriptor for ${name}@${version}`);
	}
	const { fontsource } = z
		.object({
			name: z.literal(name),
			version: z.literal(version),
			fontsource: Sha256Schema,
		})
		.parse(await response.json());
	const { readArtifact } = await import('@fontsource-utils/registry/storage');
	const { artifact, metadata } = z
		.object({ artifact: Sha256Schema, metadata: z.unknown() })
		.parse(await readArtifact(packageViewKey(fontsource), fontsource));
	if (
		expected &&
		packageView(expected.metadata, expected.manifest, artifact).hash !==
			fontsource
	) {
		throw new Error(`Package pin mismatch: ${name}@${version}`);
	}
	const prepared = PreparedArtifactSchema.parse(
		await readArtifact(
			`${preparedArtifactPrefix(id, kind, artifact)}/manifest.json`,
		),
	);
	const output =
		expected ??
		verifyPublishedOutput(id, kind, version, {
			id,
			kind,
			version,
			metadata,
			manifest: prepared.manifest,
		});
	const family = prepared.metadata;
	if (
		prepared.id !== id ||
		prepared.kind !== kind ||
		prepared.artifact !== artifact ||
		prepared.profile !== 'web-1' ||
		family.provider !== output.metadata.provider ||
		packageView(output.metadata, prepared.manifest, artifact).hash !==
			fontsource
	) {
		throw new Error(`Wrong prepared origin: ${name}@${version}`);
	}
	return {
		output,
		origin: {
			source:
				family.project?.repository ??
				(family.provenance.type === 'github'
					? family.provenance.repository
					: ''),
			version:
				family.sources.find((source) => source.sha256 === family.previewSource)
					?.fontVersion ?? '',
			license: {
				type: family.license.id,
				url: family.license.url,
				attribution: output.metadata.attribution ?? '',
			},
			type: output.metadata.provider === 'fontsource' ? 'other' : 'google',
		},
	};
}

function ranges(outputs: Output[]) {
	const groups = Map.groupBy(
		outputs.flatMap(({ manifest }) => manifest.faces),
		(face) => face.subset,
	);
	return Object.fromEntries(
		Array.from(groups, ([subset, faces]) => {
			const values = new Set(faces.map((face) => face.unicodeRange));
			return [
				subset,
				css.format(
					UnicodeSet.unionAll(Array.from(values, (value) => css.parse(value))),
				),
			];
		}),
	);
}

export async function projectPublishedRecord(
	id: string,
	versions: PublishedPackages[string],
	registry: Registry,
	downloadMonth: number,
	randomIndex: number,
	staging = false,
) {
	const family = registry.families.get(id);
	const legacy = registry.legacy[id];
	const kinds = (['static', 'variable'] as const).filter(
		(kind) => versions[kind],
	);
	const packages = await Promise.all(
		kinds.map(async (kind) => {
			const version = versions[kind];
			if (!version || !hasPackageManifest(version)) {
				return;
			}
			try {
				return {
					output: await readPublishedOutput(id, kind, version),
					origin: undefined,
				};
			} catch (error) {
				if (!staging || !isTransientRegistryError(error)) {
					throw error;
				}
				// Older Workers return the same 502 for corrupt data and outages.
				if (
					error instanceof ApiError &&
					error.status === 502 &&
					error.response.headers.get('X-Fontsource-Package-Error') !==
						'unavailable'
				) {
					throw error;
				}
				const recovered = await pinnedPackage(id, kind, version);
				logger.warn('Recovered published output from the npm pin', {
					operation: 'registry.search',
					fontId: id,
					kind,
					version,
				});
				return recovered;
			}
		}),
	);
	const scopes = packages.map((pkg) => pkg?.output);
	const outputs = scopes.filter((output) => output !== undefined);
	const { lastModified, ...metadata } = publishedFields(legacy, family, scopes);
	// Read private artifacts only when staging, never for a search-only comparison.
	async function catalogEntry() {
		const primary = scopes[0];
		const origin = primary
			? (packages[0]?.origin ??
				(await pinnedPackage(id, primary.kind, primary.version, primary))
					.origin)
			: legacy;
		const variable = outputs.find((output) => output.kind === 'variable');
		const name = primary?.manifest.family ?? legacy.family;
		const variableFamily = variable?.manifest.family;
		const axes = variable
			? packageAxes(variable.manifest, registry.axes)
			: false;
		if (axes && !Object.keys(axes).length) {
			throw new Error(`Missing axes for ${id}`);
		}
		return {
			id,
			...metadata,
			lastModified,
			variable: axes,
			family: name,
			...(axes && variableFamily !== name && { variableFamily }),
			category: primary?.metadata.category ?? legacy.category,
			version: legacy?.version ?? origin.version,
			source: origin.source,
			type: origin.type,
			license: origin.license,
			npmVersion: outputs.length
				? (versions.static ?? versions.variable)
				: legacy.npmVersion,
			// Historical details use the original ranges alongside the v5 variants.
			unicodeRange: legacy ? {} : ranges(outputs),
		};
	}
	const classifications = family?.classifications ?? [];
	const preview = family && catalogPreview(family, registry.languages);
	const tags = [...new Set(family?.tags)].sort();

	return {
		catalogEntry,
		record: {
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
		},
	};
}

export async function searchRecords(
	metadata: string,
	exportDirectory?: string,
	directory = registryData,
) {
	const registry = await readRegistry(metadata, directory);
	const published = PublicationIndexSchema.parse(
		await readJson(join(metadata, 'published.json')),
	);
	const ids = Object.keys(published);
	const missing = ids.filter((id) => !registry.families.has(id));
	if (missing.length) {
		logger.warn('Retaining legacy families with empty facets', {
			operation: 'registry.search',
			missing: missing.join(', '),
		});
	}

	const data = await listStats({
		parseAs: 'json',
		signal: AbortSignal.timeout(30_000),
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

		const { catalogEntry, record } = await projectPublishedRecord(
			id,
			published[id],
			registry,
			downloads,
			index,
			exportDirectory !== undefined,
		);
		return { record, font: exportDirectory ? await catalogEntry() : undefined };
	}, 8);
	const rows = await Promise.all(ids.map((_, index) => queue.push(index)));
	const records = rows.map((row) => row.record);
	if (!exportDirectory) {
		return { records };
	}
	const catalog = legacyCatalogSchema.parse(
		Object.fromEntries(rows.map(({ record, font }) => [record.objectID, font])),
	);
	// The API joins frozen v5 ranges only on detail reads. Include them in Git.
	const fonts = Object.fromEntries(
		Object.entries(catalog).map(([id, font]) => [
			id,
			{
				...font,
				unicodeRange: registry.legacy[id]?.unicodeRange ?? font.unicodeRange,
			},
		]),
	);
	await Promise.all([
		writeJson(join(exportDirectory, 'fonts.json'), fonts),
		writeJson(
			join(exportDirectory, 'variable.json'),
			buildVariableIndex(catalog),
		),
		writeJson(
			join(exportDirectory, 'axis-registry.json'),
			publicAxes(registry.axes),
		),
	]);
	return { catalog, records };
}

export async function publishSearch(path: string, key: string) {
	const records = (await readJson(path)) as Awaited<
		ReturnType<typeof searchRecords>
	>['records'];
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
	return records.length;
}

// Stage a content-addressed view. Only the workflow can promote its selection.
export async function stageViews(input: string) {
	const { catalog, records } = await searchRecords(input, join(input, 'api'));
	if (!catalog) {
		throw new Error('Missing API catalog');
	}
	const { putObject } = await import('@fontsource-utils/registry/storage');
	const body = Buffer.from(JSON.stringify(catalog));
	const hash = sha256(body);
	await putObject({
		key: `views/sha256/${hash}`,
		sha256: hash,
		size: body.length,
		contentType: 'application/json',
		read: async () => body,
	});
	await writeFile(
		join(input, 'selection.json'),
		JSON.stringify({ catalog: hash }),
	);
	return records;
}
