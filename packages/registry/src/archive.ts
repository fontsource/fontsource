import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { createFontContext } from '@fontsource-utils/core';
import { consola } from 'consola';
import fastq from 'fastq';
import type { z } from 'zod';

import { isDefaultArtifact } from './artifact-catalog.ts';
import { requiredDefinitions } from './build/inputs.ts';
import { artifactIdentity, processorIdentity } from './build-artifacts.ts';
import { registryData, repositoryRoot } from './data.ts';
import type { resolveDistributionSources } from './families/distribution.ts';
import {
	archiveManifestSchema,
	type Family,
	type FamilyDistribution,
	type FamilySource,
} from './families/schema.ts';
import { validateRegistry } from './families/validator.ts';
import { licenseAttribution } from './formats/package-metadata.ts';
import {
	type PreparedCatalogSchema,
	VIEW_BUCKETS,
	viewIndexKey,
} from './formats/registry.ts';
import {
	REGISTRY_PREVIEW_VERSION,
	RegistryAxesSchema,
	RegistryFamiliesSchema,
	RegistryFamilyDetailSchema,
	RegistryFamilySymbolsSchema,
	RegistryLanguagesSchema,
	RegistrySourceCapabilitiesSchema,
	RegistrySubsetSchema,
	RegistrySubsetsSchema,
	RegistryTaxonomySchema,
} from './formats/views.ts';
import { assertGitPathClean, getGitRevision } from './git.ts';
import { artifactMatrix } from './plan-web-artifacts.ts';
import {
	putCurrentObject,
	putObject,
	putSourcePreview,
	readCurrentSnapshot,
	readManifest,
	readPreparedCatalog,
	snapshotLayout,
} from './r2.ts';
import { canonicalJson, compareStrings, readJson, sha256 } from './shared.ts';

// Keep concurrent retries within the S3 client's shared retry budget.
const CONCURRENCY = 8;

const logger = consola.withTag('registry');

interface ArchiveFile {
	path: string;
	bytes: Buffer;
	size: number;
	sha256: string;
}

interface SourceFile {
	size: number;
	sha256: string;
	contentType: 'font/ttf' | 'font/otf';
	capabilities: ReturnType<typeof sourceCapabilities>;
	read?: () => Promise<Uint8Array>;
}

const createJsonFile = (path: string, value: unknown): ArchiveFile => {
	const bytes = Buffer.from(canonicalJson(value));
	return { path, bytes, size: bytes.byteLength, sha256: sha256(bytes) };
};

const fileObject = (key: string, { bytes, size, sha256 }: ArchiveFile) => ({
	key,
	size,
	sha256,
	read: async () => bytes,
});

const sourceCapabilities = (source: FamilySource) =>
	RegistrySourceCapabilitiesSchema.parse({
		glyphCount: source.inspection.glyphs,
		codepointCount: source.inspection.codepoints,
		unicodeRange: source.inspection.unicodeRange,
		features: source.inspection.features,
		outline: source.inspection.outline,
		colorTables: source.inspection.colorTables,
	});

const selectPreviewSource = (
	distribution: ReturnType<typeof resolveDistributionSources>,
): string => {
	// Prefer the normal variable source that represents the package's standard
	// axes. It gives previews the broadest useful style range from one source.
	const variable =
		distribution.variable?.find(
			(variant) => variant.axisKey === 'standard' && variant.style === 'normal',
		) ??
		distribution.variable?.find((variant) => variant.style === 'normal') ??
		distribution.variable?.find((variant) => variant.axisKey === 'standard') ??
		distribution.variable?.[0];
	if (variable) {
		return variable.source;
	}

	const staticSource = distribution.static
		?.toSorted((left, right) => {
			const leftStyle = left.style === 'normal' ? 0 : 1;
			const rightStyle = right.style === 'normal' ? 0 : 1;
			return (
				leftStyle - rightStyle ||
				Math.abs(left.weight - 400) - Math.abs(right.weight - 400) ||
				right.weight - left.weight
			);
		})
		.at(0);
	if (staticSource) {
		return staticSource.source;
	}

	throw new Error('Registry distribution has no preview source');
};

const resolvePublicCharacterDistribution = (
	characters: FamilyDistribution['characters'],
) => {
	if (characters === 'all') {
		return { type: 'all' } as const;
	}

	const slicing = characters.slicing;
	if (!slicing) {
		return { type: 'subsets', ...characters } as const;
	}

	return {
		type: 'subsets',
		defaultSubset: characters.defaultSubset,
		subsets: characters.subsets,
		slicing: slicing.definition,
		slicingSubset: slicing.subset,
	} as const;
};

const readRegistryFiles = async (root: string, paths: string[]) => {
	const registry = await Promise.all(
		paths.map(async (path): Promise<ArchiveFile> => {
			const bytes = await readFile(join(root, path));
			return { path, bytes, size: bytes.byteLength, sha256: sha256(bytes) };
		}),
	);

	// Use exactly the bytes hashed for the manifest, including optional files.
	const files = new Map(registry.map(({ path, bytes }) => [path, bytes]));
	const text = (path: string) => files.get(path)?.toString('utf8');
	return { registry, text };
};

const manifestEntry = ({ path, size, sha256 }: ArchiveFile) => ({
	path,
	size,
	sha256,
});

const addSource = (
	sources: Map<string, SourceFile>,
	source: FamilySource,
	provenance: Family['provenance'],
	contentType: SourceFile['contentType'],
) => {
	const { sha256, size, path } = source;
	const previous = sources.get(sha256);
	const capabilities = sourceCapabilities(source);

	if (previous && previous.contentType !== contentType) {
		throw new Error(`Source ${sha256} is declared as both TTF and OTF`);
	}
	if (
		previous &&
		canonicalJson(previous.capabilities) !== canonicalJson(capabilities)
	) {
		throw new Error(`Source ${sha256} has conflicting capabilities`);
	}

	// A shared source can be fetched if any family pins it to GitHub.
	const read =
		provenance.type === 'github'
			? () => readSource(path, provenance.repository, provenance.revision)
			: previous?.read;
	sources.set(sha256, { size, sha256, contentType, capabilities, read });
};

type Manifest = z.infer<typeof archiveManifestSchema>;

const createArchivePlan = async (
	root: string,
	registryRevision: string,
	previous?: Manifest,
) => {
	const {
		files,
		families,
		subsets,
		replacements,
		familyTags,
		languages,
		axes,
		taxonomy,
	} = await validateRegistry(root);
	const { registry, text } = await readRegistryFiles(root, files);
	const curatedTags = new Map<string, string[]>();
	for (const [tag, ids] of Object.entries(familyTags)) {
		for (const id of ids) {
			const tags = curatedTags.get(id) ?? [];
			tags.push(tag);
			curatedTags.set(id, tags);
		}
	}

	const getLanguageDirection = (
		language: (typeof languages)[string],
	): 'ltr' | 'rtl' => {
		const locale = new Intl.Locale(`und-${language.script}`) as Intl.Locale & {
			getTextInfo: () => { direction: 'ltr' | 'rtl' };
		};
		return locale.getTextInfo().direction;
	};
	const languageSummaries = Object.entries(languages)
		.map(([id, language]) => ({
			id,
			language: language.language,
			script: language.script,
			direction: getLanguageDirection(language),
			name: language.name,
			preferredName: language.preferredName,
			autonym: language.autonym,
			sampleText: language.sampleText,
		}))
		.toSorted((left, right) => compareStrings(left.id, right.id));

	const definitions: Record<string, z.infer<typeof RegistrySubsetSchema>> = {};
	const subsetViews = Array.from(subsets, ([id, subset]) => {
		const path = `subsets/${id}.json`;
		definitions[id] = RegistrySubsetSchema.parse({
			id,
			ranges: subset.ranges,
			slices: subset.slices?.map(({ id, ranges }) => ({ id, ranges })),
		});
		return createJsonFile(path, definitions[id]);
	});

	const previousViews = new Map(
		previous?.views.map((file) => [file.path, file.sha256]),
	);
	const processor = await processorIdentity();
	const pointers: Record<string, string> = {};
	const sourceMap = new Map<string, SourceFile>();
	const previewHashes = new Set<string>();
	const familySummaries: z.infer<typeof RegistryFamiliesSchema> = [];
	const familyViews: ArchiveFile[] = [];
	const symbolViews: ArchiveFile[] = [];

	for (const {
		provider,
		id,
		family,
		icons,
		characters,
		sources: resolved,
	} of families) {
		const directory = `families/${provider}/${id}`;
		if (icons) {
			symbolViews.push(
				createJsonFile(
					`families/${id}/symbols.json`,
					RegistryFamilySymbolsSchema.parse(icons.icons),
				),
			);
		}

		const publicDistribution = {
			...resolved,
			characters: resolvePublicCharacterDistribution(characters),
		};
		const previewSource = selectPreviewSource(publicDistribution);
		const distributedSources = new Set([
			...(publicDistribution.static?.map(({ source }) => source) ?? []),
			...(publicDistribution.variable?.map(({ source }) => source) ?? []),
		]);
		const axes = [
			...new Set(
				family.sources.flatMap(({ inspection }) =>
					inspection.axes.map(({ tag }) => tag),
				),
			),
		].toSorted(compareStrings);

		const sources = family.sources.map((source) => {
			const variable = source.inspection.axes.length > 0;
			const format = source.path.toLowerCase().endsWith('.otf') ? 'otf' : 'ttf';
			addSource(sourceMap, source, family.provenance, `font/${format}`);

			const common = {
				sha256: source.sha256,
				filename: basename(source.path),
				path: source.path,
				format,
				size: source.size,
				downloadUrl: `/v1/registry/sources/${source.sha256}`,
				previewUrl: distributedSources.has(source.sha256)
					? `/v1/registry/sources/${source.sha256}/preview/${REGISTRY_PREVIEW_VERSION}.woff2`
					: undefined,
				capabilitiesUrl: `/v1/registry/sources/${source.sha256}/capabilities`,
				fontVersion: source.inspection.fontVersion,
				glyphCount: source.inspection.glyphs,
				codepointCount: source.inspection.codepoints,
				style: source.inspection.style,
				declaredVariant: source.variant,
			};
			if (variable) {
				return {
					...common,
					type: 'variable' as const,
					weight: source.inspection.weight,
					axes: source.inspection.axes,
				};
			}
			const weight = source.inspection.weight;
			if (typeof weight !== 'number') {
				throw new Error(`Static source ${source.path} has a weight range`);
			}
			return { ...common, type: 'static' as const, weight };
		});

		const description = text(`${directory}/description.en-US.md`);
		const article = text(`${directory}/article.en-US.md`);
		const licenseText = text(`${directory}/license.txt`);
		const publicFamily = {
			id,
			family: family.family,
			displayName: family.displayName,
			provider,
			status: family.status,
			replacedBy: replacements[id],
			classifications: family.classifications,
			tags: Array.from(
				new Set([...family.tags, ...(curatedTags.get(id) ?? [])]),
			).toSorted(compareStrings),
			sourceModified: family.sourceModified,
			axes,
			primaryLanguage: family.primaryLanguage,
			primaryScript: family.primaryScript,
			primaryDirection: family.primaryLanguage
				? getLanguageDirection(languages[family.primaryLanguage])
				: undefined,
			previewSubset: family.previewSubset,
			sampleText: family.sampleText,
			previewContext: family.previewContext,
			designer: family.designer,
			license: {
				id: family.license.id,
				url: family.license.url,
			},
		};
		familySummaries.push(publicFamily);

		const detail = RegistryFamilyDetailSchema.parse({
			...publicFamily,
			languages: family.languages,
			dateAdded: family.dateAdded,
			license: {
				id: family.license.id,
				url: family.license.url,
				attribution: licenseAttribution(family.license.attribution),
				text: licenseText,
			},
			project: family.project,
			provenance:
				family.provenance.type === 'github'
					? {
							type: family.provenance.type,
							repository: `https://github.com/${family.provenance.repository}`,
							revision: family.provenance.revision,
						}
					: { type: family.provenance.type },
			content:
				description || article
					? {
							'en-US': {
								description,
								article,
							},
						}
					: undefined,
			symbols: icons
				? {
						catalogUrl: `/v1/registry/families/${id}/symbols`,
						inputModes: icons.inputModes,
					}
				: undefined,
			sources,
			previewSource,
			distribution: publicDistribution,
		});
		const view = createJsonFile(`families/${id}.json`, detail);
		familyViews.push(view);

		// Select and verify builds using the builder's actual inputs, not a list of paths.
		if (isDefaultArtifact(id)) {
			const required = [...requiredDefinitions(detail)];
			pointers[id] = artifactIdentity(processor, {
				families: [detail],
				subsets: Object.fromEntries(
					required.map((key) => [key, definitions[key]]),
				),
			});
		}
		if (previousViews.get(view.path) !== view.sha256) {
			for (const hash of distributedSources) {
				previewHashes.add(hash);
			}
		}
	}

	const sources = [...sourceMap.values()].toSorted((left, right) =>
		compareStrings(left.sha256, right.sha256),
	);
	const capabilityViews = sources.map((source) =>
		createJsonFile(
			`sources/${source.sha256}/capabilities.json`,
			source.capabilities,
		),
	);
	const views = [
		createJsonFile(
			'families.json',
			RegistryFamiliesSchema.parse(familySummaries),
		),
		createJsonFile(
			'subsets.json',
			RegistrySubsetsSchema.parse([...subsets.keys()]),
		),
		createJsonFile(
			'languages.json',
			RegistryLanguagesSchema.parse(languageSummaries),
		),
		createJsonFile('axes.json', RegistryAxesSchema.parse(axes)),
		createJsonFile('taxonomy.json', RegistryTaxonomySchema.parse(taxonomy)),
		...familyViews,
		...symbolViews,
		...capabilityViews,
		...subsetViews,
	].toSorted((left, right) => compareStrings(left.path, right.path));

	return {
		registry,
		views,
		sources,
		pointers,
		previewSources: sources.filter(({ sha256 }) => previewHashes.has(sha256)),
		manifest: archiveManifestSchema.parse({
			schemaVersion: 1,
			registryRevision,
			registry: registry.map(manifestEntry),
			views: views.map(manifestEntry),
			sources: sources.map((source) => ({
				size: source.size,
				sha256: source.sha256,
			})),
		}),
	};
};

const readSource = async (
	path: string,
	repository: string,
	revision: string,
): Promise<Uint8Array> => {
	// Some source fonts exceed jsDelivr's per-file limit, so read the pinned
	// GitHub object directly and let the registry hash verify the response.
	const encodedPath = path.split('/').map(encodeURIComponent).join('/');
	const response = await fetch(
		`https://raw.githubusercontent.com/${repository}/${revision}/${encodedPath}`,
	);
	if (!response.ok) {
		throw new Error(
			`Unable to fetch ${path}: ${response.status} ${response.statusText}`,
		);
	}
	return response.bytes();
};

type Pointers = z.infer<typeof PreparedCatalogSchema>;
const changedArtifacts = (next: Pointers, previous?: Pointers) =>
	artifactMatrix(Object.keys(next).filter((id) => next[id] !== previous?.[id]));

// Recompute the required handoff from immutable data, even if CI lost a matrix output.
export async function promoteArchive(
	registryRevision: string,
	directory: string,
	{ etag, previous }: { etag: string; previous?: Pointers },
) {
	const manifest = await readManifest(registryRevision);
	const { pointers, hash } = await readPreparedCatalog(registryRevision);
	for (const { shard, fonts } of changedArtifacts(pointers, previous).include) {
		const result = await readJson(join(directory, `shard-${shard}.json`));
		const expected = Object.fromEntries(fonts.map((id) => [id, pointers[id]]));
		if (!isDeepStrictEqual(result, expected)) {
			throw new Error(`Incomplete or mismatched artifact shard ${shard}`);
		}
	}
	await putCurrentObject(
		Buffer.from(canonicalJson({ schemaVersion: 1, registryRevision })),
		hash,
		etag,
		manifest.indexedViews,
	);
}

function viewObjects(
	revision: string,
	views: ArchiveFile[],
	indexed: boolean,
	previous?: Manifest,
) {
	const objects: ReturnType<typeof fileObject>[] = [];
	const known = new Set(
		previous?.indexedViews ? previous.views.map((file) => file.sha256) : [],
	);
	const indexes = new Map<string, Record<string, string>>();
	if (indexed) {
		// Write empty buckets too: a missing bucket means an incomplete snapshot.
		for (let i = 0; i < VIEW_BUCKETS; i++) {
			indexes.set(viewIndexKey(revision, i), {});
		}
	}
	for (const file of views) {
		if (!indexed || !file.path.includes('/')) {
			objects.push(fileObject(`snapshots/${revision}/api/${file.path}`, file));
			continue;
		}
		const entries = indexes.get(viewIndexKey(revision, file.path));
		if (!entries) {
			throw new Error('Missing view bucket');
		}
		entries[file.path] = file.sha256;
		if (!known.has(file.sha256)) {
			objects.push(fileObject(`views/sha256/${file.sha256}`, file));
			known.add(file.sha256);
		}
	}
	for (const [key, entries] of indexes) {
		objects.push(fileObject(key, createJsonFile(key, entries)));
	}
	return objects;
}

export const publishArchive = async (
	root: string,
	registryRevision: string,
	{
		previous,
		pointers,
		indexed = false,
	}: { previous?: Manifest; pointers?: Pointers; indexed?: boolean } = {},
) => {
	logger.start(`Planning snapshot ${registryRevision}`);
	const plan = await createArchivePlan(root, registryRevision, previous);
	logger.success(
		`Planned ${plan.registry.length} registry files, ${plan.views.length} API views, and ${plan.sources.length} source fonts`,
	);

	// Only a completed snapshot can vouch for existing content-addressed objects.
	// Full reconciliations omit the baseline and recheck everything in storage.
	const knownRegistry = new Set(previous?.registry.map((file) => file.sha256));
	const knownSources = new Map(
		previous?.sources.map((file) => [file.sha256, file.size]),
	);
	const registryObjects = [
		...new Map(plan.registry.map((file) => [file.sha256, file])).values(),
	];
	const objects = [
		...registryObjects
			.filter((file) => !knownRegistry.has(file.sha256))
			.map((file) => fileObject(`registry/sha256/${file.sha256}`, file)),
		...viewObjects(registryRevision, plan.views, indexed, previous),
		...plan.sources
			.filter((source) => knownSources.get(source.sha256) !== source.size)
			.map((source) => ({
				...source,
				key: `sources/sha256/${source.sha256}`,
			})),
	];

	logger.start(`Processing ${objects.length} archive objects`);
	const uploads = fastq.promise(putObject, CONCURRENCY);
	let processed = 0;
	await Promise.all(
		objects.map(async (object) => {
			await uploads.push(object);
			processed += 1;
			if (processed % 500 === 0 && processed < objects.length) {
				logger.info(`Processed ${processed}/${objects.length} archive objects`);
			}
		}),
	);
	logger.success(`Processed ${objects.length} archive objects`);

	const previews = plan.previewSources;
	logger.start(`Archiving ${previews.length} full-source WOFF2 previews`);
	const ctx = createFontContext();
	try {
		// Compress one source at a time to bound WASM memory for large CJK fonts.
		for (const [index, source] of previews.entries()) {
			await putSourcePreview(ctx, source);
			if ((index + 1) % 500 === 0) {
				logger.info(`Processed ${index + 1}/${previews.length} previews`);
			}
		}
	} finally {
		ctx.destroy();
	}

	const index = createJsonFile(
		`snapshots/${registryRevision}/artifacts.json`,
		plan.pointers,
	);
	await putObject(fileObject(index.path, index));
	const manifest = createJsonFile(
		`snapshots/${registryRevision}/manifest.json`,
		indexed ? { ...plan.manifest, indexedViews: true } : plan.manifest,
	);
	await putObject({
		...fileObject(manifest.path, manifest),
		indexedViews: indexed,
	});
	logger.success(`Archived snapshot ${registryRevision}`);
	return changedArtifacts(plan.pointers, pointers);
};

export async function archiveRegistry({
	base,
	indexed,
	full,
	stage,
	promote,
}: {
	base: string;
	indexed?: boolean;
	full?: boolean;
	stage?: boolean;
	promote?: string;
}) {
	assertGitPathClean(repositoryRoot, 'registry/data');
	const revision = getGitRevision(repositoryRoot);
	if (!base || Boolean(stage) === Boolean(promote)) {
		throw new Error(
			'Specify --base <live-revision> [--full] and either --stage or --promote <shard-directory>',
		);
	}
	const live = await readCurrentSnapshot();
	if (live.revision !== base) {
		// A successful switch may have lost its acknowledgement.
		if (
			promote &&
			live.revision === revision &&
			live.artifacts === (await readPreparedCatalog(revision)).hash
		) {
			return;
		}
		throw new Error('The live registry changed; replan the catalog update');
	}
	// A legacy pointer has no catalog to reuse. Verify every family on first cutover.
	const prior =
		!full && live.artifacts !== undefined
			? await readPreparedCatalog(base)
			: undefined;
	if (prior && prior.hash !== live.artifacts) {
		throw new Error('Wrong live artifact index');
	}
	if (promote) {
		await promoteArchive(revision, promote, {
			etag: live.etag,
			previous: prior?.pointers,
		});
	} else {
		const previous = full ? undefined : await readManifest(base);
		const layout = await snapshotLayout(revision);
		return publishArchive(registryData, revision, {
			indexed: layout ?? indexed,
			previous,
			pointers: prior?.pointers,
		});
	}
}
