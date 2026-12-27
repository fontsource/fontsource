import { basename } from 'node:path';

import { selectDefinitions } from '@fontsource-utils/distribution';
import {
	archiveManifestSchema,
	type Family,
	type FamilyDistribution,
	type FamilySource,
} from '@fontsource-utils/formats/family';
import { licenseAttribution } from '@fontsource-utils/formats/package-metadata';
import type { PreparedCatalogSchema } from '@fontsource-utils/formats/registry';
import {
	VIEW_BUCKETS,
	viewIndexKey,
} from '@fontsource-utils/formats/view-index';
import {
	REGISTRY_PREVIEW_VERSION,
	RegistryAxesSchema,
	RegistryFamiliesSchema,
	type RegistryFamilyDetail,
	RegistryFamilyDetailSchema,
	RegistryLanguagesSchema,
	RegistrySourceCapabilitiesSchema,
	RegistrySubsetSchema,
	RegistrySubsetsSchema,
} from '@fontsource-utils/formats/views';
import type { resolveDistributionSources } from '@fontsource-utils/providers/distribution';
import type { z } from 'zod';

import {
	artifactIdentity,
	processorIdentities,
} from '../artifacts/identity.ts';
import { type BuildInputs, buildFamily } from '../build/inputs.ts';
import { validateRegistry } from '../families/validator.ts';
import { canonicalJson, compareStrings, sha256 } from '../shared.ts';

const readPinnedSource = async (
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

export type Pointers = z.infer<typeof PreparedCatalogSchema>;

type Registry = Awaited<ReturnType<typeof validateRegistry>>;

// Retired families keep their last live artifact, even when the processor changes.
function retainsArtifact(registry: Registry, id: string) {
	return registry.deprecations.get(id)?.retired;
}

function estimateWork(
	{ id, family, sources, characters }: Registry['families'][number],
	subsets: Registry['subsets'],
) {
	const targets =
		(sources.static?.length ?? 0) + (sources.variable?.length ?? 0);
	let parts = 1;
	if (characters !== 'all') {
		parts = characters.subsets.length;
		if (characters.slicing) {
			parts += subsets.get(characters.slicing.definition)?.slices?.length ?? 0;
		}
	}
	// Rank one face like 64 KiB of input, but balance the two costs separately.
	const size =
		family.sources.reduce((sum, source) => sum + source.size, 0) / (64 * 1024);
	const faces = targets * parts;
	return { id, size, faces, weight: size + faces };
}

export async function changedArtifacts(
	next: Pointers,
	previous?: Pointers,
	registry?: Pick<Registry, 'families' | 'subsets'>,
) {
	const changed = new Set(
		Object.keys(next).filter((id) => next[id] !== previous?.[id]),
	);
	const count = Math.min(16, Math.ceil(changed.size / 25));
	if (count < 2) {
		return { include: count ? [{ shard: 1, fonts: [...changed].sort() }] : [] };
	}

	// Promotion reconstructs the same assignments from the pinned checkout.
	const { families, subsets } = registry ?? (await validateRegistry());
	const work = families
		.filter(({ id }) => changed.has(id))
		.map((family) => estimateWork(family, subsets))
		.sort((a, b) => b.weight - a.weight || compareStrings(a.id, b.id));
	if (work.length !== changed.size) {
		throw new Error('Artifact index references missing registry families');
	}

	const shards = Array.from(
		{ length: count },
		(): { fonts: string[]; size: number; faces: number } => ({
			fonts: [],
			size: 0,
			faces: 0,
		}),
	);
	for (const { id, size, faces } of work) {
		const cost = size > faces ? 'size' : 'faces';
		const shard = shards.reduce((a, b) => (a[cost] <= b[cost] ? a : b));
		shard.fonts.push(id);
		shard.size += size;
		shard.faces += faces;
	}
	return { include: shards.map(({ fonts }, i) => ({ shard: i + 1, fonts })) };
}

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
	kind: 'metadata' as const,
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

	const { slicing, ...selection } = characters;
	return {
		type: 'subsets',
		...selection,
		...(slicing && {
			slicing: slicing.definition,
			slicingSubset: slicing.subset,
		}),
	} as const;
};

const manifestEntry = ({ path, size, sha256 }: ArchiveFile) => ({
	path,
	size,
	sha256,
});

const sourceFormat = (path: string) =>
	path.toLowerCase().endsWith('.otf') ? 'otf' : 'ttf';

const addSource = (
	sources: Map<string, SourceFile>,
	source: FamilySource,
	provenance: Family['provenance'],
) => {
	const contentType = `font/${sourceFormat(source.path)}` as const;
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
			? () => readPinnedSource(path, provenance.repository, provenance.revision)
			: previous?.read;
	sources.set(sha256, { size, sha256, contentType, capabilities, read });
};

export type Manifest = z.infer<typeof archiveManifestSchema>;

interface ArchiveBaseline {
	previous?: Manifest;
	pointers?: Pointers;
}

const getLanguageDirection = (language: { script: string }): 'ltr' | 'rtl' => {
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: Node 26 implements getTextInfo ahead of the TypeScript Intl declarations.
	const locale = new Intl.Locale(`und-${language.script}`) as Intl.Locale & {
		getTextInfo: () => { direction: 'ltr' | 'rtl' };
	};
	return locale.getTextInfo().direction;
};

function projectRegistry(registry: Registry) {
	const { files, families, subsets, deprecations, familyTags, languages } =
		registry;
	const curatedTags = new Map<string, string[]>();
	for (const [tag, ids] of Object.entries(familyTags)) {
		for (const id of ids) {
			const tags = curatedTags.get(id) ?? [];
			tags.push(tag);
			curatedTags.set(id, tags);
		}
	}

	const definitions: Record<string, z.infer<typeof RegistrySubsetSchema>> = {};
	for (const [id, { unicodeRange, slices }] of subsets) {
		definitions[id] = RegistrySubsetSchema.parse({ id, unicodeRange, slices });
	}

	// A shared source must be consistent across the registry, even for a local build.
	const sourceMap = new Map<string, SourceFile>();
	for (const { family } of families) {
		for (const source of family.sources) {
			addSource(sourceMap, source, family.provenance);
		}
	}

	async function projectFamily({
		provider,
		id,
		family,
		icons,
		licenseText,
		characters,
		sources: resolved,
	}: (typeof families)[number]) {
		const deprecation = deprecations.get(id);
		const directory = `families/${provider}/${id}`;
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
			const format = sourceFormat(source.path);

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

		const [description, article] = await Promise.all([
			files.text(`${directory}/description.en-US.md`),
			files.text(`${directory}/article.en-US.md`),
		]);
		const publicFamily = {
			id,
			family: family.family,
			displayName: family.displayName,
			provider,
			status: family.status,
			replacedBy: deprecation?.replacements[0]?.id,
			deprecation,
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
							rfn: family.provenance.rfn,
						}
					: family.provenance,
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

		return { summary: publicFamily, detail, distributedSources };
	}
	function buildInputs(detail: RegistryFamilyDetail): BuildInputs {
		return {
			family: buildFamily(detail),
			subsets: selectDefinitions(detail, definitions),
		};
	}
	return { definitions, sourceMap, projectFamily, buildInputs };
}

// A local build needs the same family data, not a serialized copy of every API view.
export async function localBuildInputs(
	root: string,
	ids: readonly string[] | 'live',
) {
	const registry = await validateRegistry(root);
	const { buildInputs, projectFamily } = projectRegistry(registry);
	const selected = ids === 'live' ? undefined : new Set(ids);
	const inputs = new Map<string, BuildInputs>();
	for (const entry of registry.families) {
		// Explicit local replays may still request retired families.
		if (
			selected ? !selected.has(entry.id) : retainsArtifact(registry, entry.id)
		) {
			continue;
		}
		const { detail } = await projectFamily(entry);
		inputs.set(entry.id, buildInputs(detail));
	}
	return inputs;
}

// Source reads remain lazy until storage confirms an object is missing.
export const createArchivePlan = async (
	root: string,
	registryRevision: string,
	{ previous, pointers: baseline }: ArchiveBaseline = {},
) => {
	const validated = await validateRegistry(root, { retainFiles: true });
	const { files, families, subsets, languages, axes, taxonomy } = validated;
	const { definitions, sourceMap, projectFamily, buildInputs } =
		projectRegistry(validated);
	const registry = await Promise.all(
		Array.from(files.paths, async (path) => {
			const bytes = await files.read(path);
			return { path, bytes, size: bytes.byteLength, sha256: sha256(bytes) };
		}),
	);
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

	const subsetViews = Object.entries(definitions).map(([id, subset]) =>
		createJsonFile(`subsets/${id}.json`, subset),
	);
	const previousViews = new Map(
		previous?.views.map((file) => [file.path, file.sha256]),
	);
	const { processor } = await processorIdentities();
	const pointers: Record<string, string> = {};
	const previewHashes = new Set<string>();
	const familySummaries: z.infer<typeof RegistryFamiliesSchema> = [];
	const familyViews: ArchiveFile[] = [];

	for (const entry of families) {
		const { id, icons } = entry;
		const { summary, detail, distributedSources } = await projectFamily(entry);
		familySummaries.push(summary);
		if (icons) {
			familyViews.push(
				createJsonFile(`families/${id}/symbols.json`, icons.icons),
			);
		}
		const view = createJsonFile(`families/${id}.json`, detail);
		familyViews.push(view);

		// Retirement changes the catalog, never the last live preview.
		if (retainsArtifact(validated, id)) {
			const pinned = baseline?.[id];
			if (!pinned) {
				throw new Error(`No live artifact to retain for ${id}`);
			}
			pointers[id] = pinned;
			continue;
		}

		// Select and verify builds using the builder's actual inputs, not a list of paths.
		pointers[id] = artifactIdentity(processor, buildInputs(detail));
		if (
			previousViews.get(view.path) !== view.sha256 &&
			baseline?.[id] !== pointers[id]
		) {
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
		createJsonFile('taxonomy.json', taxonomy),
		...familyViews,
		...capabilityViews,
		...subsetViews,
	].toSorted((left, right) => compareStrings(left.path, right.path));

	// Only a completed snapshot can vouch for existing content-addressed objects.
	// Full reconciliations omit the baseline and recheck everything in storage.
	const knownRegistry = new Set(previous?.registry.map((file) => file.sha256));
	const knownSources = new Map(
		previous?.sources.map((file) => [file.sha256, file.size]),
	);
	const registryObjects = [
		...new Map(registry.map((file) => [file.sha256, file])).values(),
	];
	const objects = [
		...registryObjects
			.filter((file) => !knownRegistry.has(file.sha256))
			.map((file) => fileObject(`registry/sha256/${file.sha256}`, file)),
		...viewObjects(registryRevision, views, previous),
		...sources
			.filter((source) => knownSources.get(source.sha256) !== source.size)
			.map((source) => ({
				...source,
				kind: 'font' as const,
				key: `sources/sha256/${source.sha256}`,
			})),
	];

	const index = createJsonFile(
		`snapshots/${registryRevision}/artifacts.json`,
		pointers,
	);
	const manifest = createJsonFile(
		`snapshots/${registryRevision}/manifest.json`,
		archiveManifestSchema.parse({
			schemaVersion: 1,
			registryRevision,
			registry: registry.map(manifestEntry),
			indexedViews: true,
			views: views.map(manifestEntry),
			sources: sources.map(({ size, sha256 }) => ({ size, sha256 })),
		}),
	);
	return {
		objects,
		eligible: Object.keys(pointers).length,
		matrix: await changedArtifacts(pointers, baseline, { families, subsets }),
		index: fileObject(index.path, index),
		manifest: {
			...fileObject(manifest.path, manifest),
			metadata: { views: 'indexed' },
		},
		previewSources: sources.filter(({ sha256 }) => previewHashes.has(sha256)),
	};
};

function viewObjects(
	revision: string,
	views: ArchiveFile[],
	previous?: Manifest,
) {
	const objects: (ReturnType<typeof fileObject> & {
		metadata?: Record<string, string>;
	})[] = [];
	const known = new Set(
		previous?.indexedViews
			? previous.views
					.filter((file) => file.path.includes('/'))
					.map((file) => file.sha256)
			: [],
	);
	const indexes = new Map<string, Record<string, string>>();
	// Write empty buckets too: a missing bucket means an incomplete snapshot.
	for (let i = 0; i < VIEW_BUCKETS; i++) {
		indexes.set(viewIndexKey(revision, i), {});
	}
	for (const file of views) {
		if (!file.path.includes('/')) {
			objects.push(fileObject(`snapshots/${revision}/api/${file.path}`, file));
			continue;
		}
		const entries = indexes.get(viewIndexKey(revision, file.path));
		if (!entries) {
			throw new Error('Missing view bucket');
		}
		entries[file.path] = file.sha256;
		if (!known.has(file.sha256)) {
			const object = fileObject(`views/sha256/${file.sha256}`, file);
			objects.push(
				file.path.startsWith('subsets/')
					? { ...object, metadata: { coverage: 'css' } }
					: object,
			);
			known.add(file.sha256);
		}
	}
	for (const [key, entries] of indexes) {
		objects.push(fileObject(key, createJsonFile(key, entries)));
	}
	return objects;
}
