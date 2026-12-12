import { appendFile, readFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';

import { createFontContext } from '@fontsource-utils/core';
import { consola } from 'consola';
import fastq from 'fastq';
import type { z } from 'zod';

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
} from '../views.ts';
import { promoteArtifacts } from './build-artifacts.ts';
import { assertGitPathClean, getGitRevision } from './git.ts';
import { artifactMatrix } from './plan-web-artifacts.ts';
import {
	putCurrentObject,
	putObject,
	putSourcePreview,
	readManifest,
} from './r2.ts';
import {
	archiveManifestSchema,
	axisRegistrySchema,
	type Family,
	type FamilySource,
	familyDistributionSchema,
	familyIconsSchema,
	familySchema,
	familyTagsSchema,
	languageCatalogSchema,
	replacementRegistrySchema,
	subsetDefinitionSchema,
	taxonomySchema,
} from './schema.ts';
import { canonicalJson, compareStrings, sha256 } from './shared.ts';
import {
	listFamilyKeys,
	listFiles,
	listSubsetIds,
	resolveDistributionSources,
	validateRegistry,
} from './validator.ts';

// Keep concurrent retries within the S3 client's shared retry budget.
const CONCURRENCY = 8;
const REPOSITORY_ROOT = resolve(import.meta.dirname, '../..');
const REGISTRY_ROOT = join(REPOSITORY_ROOT, 'registry', 'data');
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
	characters: ReturnType<typeof familyDistributionSchema.parse>['characters'],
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

const readRegistryFiles = async (root: string) => {
	const registry = await Promise.all(
		(await listFiles(root)).map(async (path): Promise<ArchiveFile> => {
			const bytes = await readFile(join(root, path));
			return { path, bytes, size: bytes.byteLength, sha256: sha256(bytes) };
		}),
	);

	// Use exactly the bytes hashed for the manifest, including optional files.
	const files = new Map(registry.map(({ path, bytes }) => [path, bytes]));
	const text = (path: string) => files.get(path)?.toString('utf8');
	const json = (path: string): unknown => {
		const value = text(path);
		return value === undefined ? undefined : JSON.parse(value);
	};

	return { registry, text, json };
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
	await validateRegistry(root);
	const { registry, text, json } = await readRegistryFiles(root);
	const familyKeys = await listFamilyKeys(root);
	const subsetIds = await listSubsetIds(root);
	const replacements = replacementRegistrySchema.parse(
		json('replacements.json'),
	);

	const familyTags = familyTagsSchema.parse(json('family-tags.json'));
	const curatedTags = new Map<string, string[]>();
	for (const [tag, ids] of Object.entries(familyTags)) {
		for (const id of ids) {
			const tags = curatedTags.get(id) ?? [];
			tags.push(tag);
			curatedTags.set(id, tags);
		}
	}

	const languages = languageCatalogSchema.parse(json('languages.json'));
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

	const subsets = subsetIds.map((id) => {
		const path = `subsets/${id}.json`;
		const subset = subsetDefinitionSchema.parse(json(path));
		return createJsonFile(
			path,
			RegistrySubsetSchema.parse({
				id,
				ranges: subset.ranges,
				slices: subset.slices?.map(({ id, ranges }) => ({ id, ranges })),
			}),
		);
	});

	const previousViews = new Map(
		previous?.views.map((file) => [file.path, file.sha256]),
	);
	const changed = (file: ArchiveFile) =>
		previousViews.get(file.path) !== file.sha256;
	const changedSubsets = new Set(
		subsets.filter(changed).map((file) => basename(file.path, '.json')),
	);

	const builds: string[] = [];
	const sourceMap = new Map<string, SourceFile>();
	const previewHashes = new Set<string>();
	const familySummaries: z.infer<typeof RegistryFamiliesSchema> = [];
	const familyViews: ArchiveFile[] = [];
	const symbolViews: ArchiveFile[] = [];

	for (const familyKey of familyKeys) {
		const [provider, id] = familyKey.split('/') as [string, string];
		const directory = `families/${familyKey}`;
		const family = familySchema.parse(json(`${directory}/family.json`));
		const iconsValue = json(`${directory}/icons.json`);
		const icons = iconsValue ? familyIconsSchema.parse(iconsValue) : undefined;
		if (icons) {
			symbolViews.push(
				createJsonFile(
					`families/${id}/symbols.json`,
					RegistryFamilySymbolsSchema.parse(icons.icons),
				),
			);
		}

		const distribution = familyDistributionSchema.parse(
			json(`${directory}/distribution.json`),
		);
		const publicDistribution = {
			...resolveDistributionSources(distribution, family, id),
			characters: resolvePublicCharacterDistribution(distribution.characters),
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

		const view = createJsonFile(
			`families/${id}.json`,
			RegistryFamilyDetailSchema.parse({
				...publicFamily,
				languages: family.languages,
				dateAdded: family.dateAdded,
				license: {
					id: family.license.id,
					url: family.license.url,
					attribution: family.license.attribution,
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
			}),
		);
		familyViews.push(view);

		// Subset changes affect web packages, not previews of the original fonts.
		const familyChanged = changed(view);
		const { characters } = distribution;
		const subsetChanged =
			characters !== 'all' &&
			(characters.subsets.some(({ definition }) =>
				changedSubsets.has(definition),
			) ||
				(characters.slicing &&
					changedSubsets.has(characters.slicing.definition)));
		if (familyChanged || subsetChanged) {
			builds.push(id);
		}
		if (familyChanged) {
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
	const axes = axisRegistrySchema.parse(json('axes.json'));
	const taxonomy = taxonomySchema.parse(json('taxonomy.json'));
	const views = [
		createJsonFile(
			'families.json',
			RegistryFamiliesSchema.parse(familySummaries),
		),
		createJsonFile('subsets.json', RegistrySubsetsSchema.parse(subsetIds)),
		createJsonFile(
			'languages.json',
			RegistryLanguagesSchema.parse(languageSummaries),
		),
		createJsonFile('axes.json', RegistryAxesSchema.parse(axes)),
		createJsonFile('taxonomy.json', RegistryTaxonomySchema.parse(taxonomy)),
		...familyViews,
		...symbolViews,
		...capabilityViews,
		...subsets,
	].toSorted((left, right) => compareStrings(left.path, right.path));

	return {
		registry,
		views,
		sources,
		builds,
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

export const promoteArchive = async (registryRevision: string) => {
	await putCurrentObject(
		Buffer.from(canonicalJson({ schemaVersion: 1, registryRevision })),
	);
};

export const publishArchive = async (
	root: string,
	registryRevision: string,
	previous?: Manifest,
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
		...plan.views.map((file) =>
			fileObject(`snapshots/${registryRevision}/api/${file.path}`, file),
		),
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

	const manifest = createJsonFile(
		`snapshots/${registryRevision}/manifest.json`,
		plan.manifest,
	);
	await putObject(fileObject(manifest.path, manifest));
	logger.success(`Archived snapshot ${registryRevision}`);
	return artifactMatrix(plan.builds);
};

if (import.meta.main) {
	assertGitPathClean(REPOSITORY_ROOT, 'registry/data');
	const revision = getGitRevision(REPOSITORY_ROOT);
	const [action, ...args] = process.argv.slice(2);
	if (args.some((arg) => arg.startsWith('-'))) {
		throw new Error('Specify only one archive action');
	}

	const [input, shards] = args;
	if (action === '--promote') {
		if (args.length !== 2 || !input || !/^\d+$/.test(shards)) {
			throw new Error(
				'Usage: archive --promote <pointer-directory> <shard-count>',
			);
		}
		await readManifest(revision);
		await promoteArtifacts(input, Number(shards));
		await promoteArchive(revision);
	} else if (action === '--stage' && args.length <= 1) {
		const previous = input ? await readManifest(input) : undefined;
		const matrix = await publishArchive(REGISTRY_ROOT, revision, previous);
		if (matrix.include.length && process.env.GITHUB_OUTPUT) {
			await appendFile(
				process.env.GITHUB_OUTPUT,
				`matrix=${JSON.stringify(matrix)}\n`,
			);
		}
	} else if (action === '--publish' && !args.length) {
		await publishArchive(REGISTRY_ROOT, revision);
		await promoteArchive(revision);
	} else {
		throw new Error(
			'Specify --stage [baseline], --promote <pointer-directory> <shard-count> or --publish',
		);
	}
}
