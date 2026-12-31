import { hash } from 'node:crypto';
import { cp, mkdir, mkdtempDisposable, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
	archiveManifestSchema,
	familyOverridesSchema,
	familySchema,
	familyTagsSchema,
	subsetDefinitionSchema,
} from '@fontsource-utils/formats/family';
import { PreparedCatalogSchema } from '@fontsource-utils/formats/registry';
import { viewIndexKey } from '@fontsource-utils/formats/view-index';
import {
	RegistryFamiliesSchema,
	RegistryFamilyDetailSchema,
	RegistryFamilySymbolsSchema,
	RegistrySourceCapabilitiesSchema,
} from '@fontsource-utils/formats/views';
import { http, server } from '@fontsource-utils/testing/http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { promoteArchive, publishArchive } from './archive.ts';
import { artifactIdentity, processorIdentities } from './artifacts/identity.ts';
import { loadBuildSnapshot } from './build/inputs.ts';
import {
	changedArtifacts,
	createArchivePlan,
	localBuildInputs,
} from './catalog/plan.ts';
import { registryData } from './data.ts';
import { validateRegistry } from './families/validator.ts';
import * as r2 from './fixtures/archive-storage.ts';
import { readJson, writeJson } from './shared.ts';

vi.mock('./r2.ts', () => import('./fixtures/archive-storage.ts'));

const REGISTRY_ROOT = registryData;
const REVISION = 'a'.repeat(40);
// Keep archive coverage independent of the growing catalog. CI validates the full registry.
const FAMILY_KEYS = [
	'google/abel',
	'fontsource/adwaita-sans',
	'google/alegreya-sans',
	'fontsource/bravura',
	'fontsource/dejavu-math',
	'fontsource/dseg7-classic',
	'google/ek-mukta',
	'google/ibm-plex-mono',
	'google/jsmath-cmr10',
	'google-icons/material-icons',
	'fontsource/metropolis',
	'fontsource/nebula-sans',
	'google/noto-sans-jp',
	'google/noto-color-emoji-compat-test',
	'fontsource/yakuhanjp',
	'google/mukta', // Replacement target for ek-mukta.
];

// Capture one publication before resetting the storage spies for each test.
async function captureArchive(root: string) {
	const result = await publishArchive(root, REVISION);
	const objects = r2.putObject.mock.calls.map(([object]) => object);
	const previews = r2.putSourcePreview.mock.calls.map(
		([, source]) => source.sha256,
	);
	const bodies = new Map<string, unknown>();
	for (const { key, read } of objects) {
		if (read && (key.startsWith('views/') || key.startsWith('snapshots/'))) {
			bodies.set(key, JSON.parse(Buffer.from(await read()).toString()));
		}
	}
	const manifest = archiveManifestSchema.parse(
		bodies.get(`snapshots/${REVISION}/manifest.json`),
	);
	const pointers = PreparedCatalogSchema.parse(
		bodies.get(`snapshots/${REVISION}/artifacts.json`),
	);
	const views = new Map<string, unknown>();
	for (const { path, sha256 } of manifest.views) {
		const key = path.includes('/')
			? `views/sha256/${sha256}`
			: `snapshots/${REVISION}/api/${path}`;
		views.set(path, bodies.get(key));
	}
	return {
		...result,
		objects,
		previews,
		manifest,
		pointers,
		views,
		bodies,
		promoted: r2.putCurrentObject.mock.calls.length > 0,
	};
}

describe('registry source archive', () => {
	let directory: Awaited<ReturnType<typeof mkdtempDisposable>>;
	let root: string;
	let processor: string;
	let archive: Awaited<ReturnType<typeof captureArchive>>;
	const familyView = (id: string) =>
		RegistryFamilyDetailSchema.parse(archive.views.get(`families/${id}.json`));

	beforeAll(async () => {
		directory = await mkdtempDisposable(join(tmpdir(), 'registry-archive-'));
		root = directory.path;
		processor = (await processorIdentities()).processor;
		await Promise.all(
			[
				'upstreams.json',
				'axes.json',
				'languages.json',
				'taxonomy.json',
				'google-web',
				'subsets',
				...FAMILY_KEYS.map((key) => `families/${key}`),
			].map((path) =>
				cp(join(REGISTRY_ROOT, path), join(root, path), { recursive: true }),
			),
		);
		const ids = new Set(FAMILY_KEYS.map((key) => key.split('/')[1]));
		const tags = familyTagsSchema.parse(
			await readJson(join(REGISTRY_ROOT, 'family-tags.json')),
		);
		await writeJson(
			join(root, 'family-tags.json'),
			Object.fromEntries(
				Object.entries(tags)
					.map(
						([tag, families]) =>
							[tag, families.filter((id) => ids.has(id))] as const,
					)
					.filter(([, families]) => families.length > 0),
			),
		);
		const overrides = familyOverridesSchema.parse(
			await readJson(join(REGISTRY_ROOT, 'family-overrides.json')),
		);
		await writeJson(
			join(root, 'family-overrides.json'),
			Object.fromEntries(
				Object.entries(overrides).filter(([id]) => ids.has(id)),
			),
		);
		// Start with a recommendation only; the retirement test pins its live artifact.
		await writeJson(join(root, 'deprecations.json'), {
			'ek-mukta': { replacements: ['mukta'] },
		});

		const path = join(root, 'families/fontsource/metropolis/family.json');
		const family = familySchema.parse(await readJson(path));
		await writeJson(path, {
			...family,
			provenance: {
				...family.provenance,
				rfn: { agreement: 'RFN-0042' },
			},
			project: {
				...family.project,
				homepage: 'https://example.org/fonts/metropolis',
				donation: { name: 'Example', url: 'https://example.org/support' },
			},
		});
		archive = await captureArchive(root);
	}, 30_000);
	afterAll(() => directory?.remove());

	it('publishes archive objects before the manifest and current pointer', async () => {
		const { objects, pointers, matrix, eligible } = archive;
		expect(archive.promoted).toBe(false);
		const keys = objects.map(({ key }) => key);
		expect(keys.slice(-2)).toEqual([
			`snapshots/${REVISION}/artifacts.json`,
			`snapshots/${REVISION}/manifest.json`,
		]);
		expect(keys.some((key) => key.startsWith('registry/sha256/'))).toBe(true);
		expect(
			objects.find(({ key }) => key.startsWith('sources/'))?.contentType,
		).toMatch(/^font\/(?:otf|ttf)$/);
		const index = objects.at(-2);
		expect.assert(index);
		expect(eligible).toBe(Object.keys(pointers).length);
		expect(Object.keys(pointers).sort()).toEqual(matrix.include[0].fonts);
		expect(matrix).toMatchSnapshot();
		r2.readPreparedCatalog.mockResolvedValue({ pointers, hash: index.sha256 });
		await using temp = await mkdtempDisposable(join(tmpdir(), 'pointers-'));
		const promote = () => promoteArchive(REVISION, temp.path, { etag: 'base' });
		await expect(promote()).rejects.toThrow('shard-1.json');
		const shard = join(temp.path, 'shard-1.json');
		await writeJson(shard, { ...pointers, abel: 'c'.repeat(64) });
		await expect(promote()).rejects.toThrow('mismatched artifact shard');
		expect(r2.putCurrentObject).not.toHaveBeenCalled();
		await writeJson(shard, pointers);
		r2.putCurrentObject.mockRejectedValueOnce(new Error('switch failed'));
		await expect(promote()).rejects.toThrow('switch failed');
		await promote();
		expect(r2.putCurrentObject).toHaveBeenLastCalledWith(
			expect.any(Uint8Array),
			index.sha256,
			'base',
		);
		const [current] = r2.putCurrentObject.mock.calls.at(-1) ?? [];
		expect.assert(current);
		expect(JSON.parse(Buffer.from(current).toString())).toEqual({
			schemaVersion: 1,
			registryRevision: REVISION,
		});
	});

	it('keeps large sliced families apart regardless of input order', async () => {
		const { families, subsets } = await validateRegistry(root);
		// Duplicate the fixture batch so alphabetical round-robin pairs both large builds.
		const batch = families.concat(
			families.map((f) => ({ ...f, id: `z-${f.id}` })),
		);
		const next = Object.fromEntries(
			batch.map(({ id }) => [id, 'a'.repeat(64)]),
		);
		const plan = (families: typeof batch) =>
			changedArtifacts(next, undefined, { families, subsets });
		const matrix = await plan(batch);
		const groups = matrix.include.map(({ fonts }) => fonts);
		expect(groups.flat().sort()).toEqual(Object.keys(next).sort());
		expect(
			groups.find((group) => group.includes('noto-sans-jp')),
		).not.toContain('z-noto-sans-jp');
		expect(await plan(batch.toReversed())).toEqual(matrix);
	});

	it('archives exactly one preview for each distributed source', () => {
		const { views, previews } = archive;
		const distributedHashes = new Set<string>();
		for (const [path, value] of views) {
			if (!path.startsWith('families/') || path.endsWith('/symbols.json')) {
				continue;
			}
			const family = RegistryFamilyDetailSchema.parse(value);
			const distributed = new Set(
				[
					...(family.distribution.static ?? []),
					...(family.distribution.variable ?? []),
				].map(({ source }) => source),
			);
			for (const source of family.sources) {
				expect(Boolean(source.previewUrl), `${path}: ${source.sha256}`).toBe(
					distributed.has(source.sha256),
				);
			}
			for (const hash of distributed) {
				distributedHashes.add(hash);
			}
		}
		expect(previews.toSorted()).toEqual([...distributedHashes].sort());
	});

	it('reconstructs build identities from the pinned family and definitions alone', async () => {
		const { views, pointers } = archive;
		server.use(
			http.get('https://api.fontsource.org/v1/registry/*', ({ request }) => {
				const url = new URL(request.url);
				expect(url.searchParams.get('revision')).toBe(REVISION);
				const path = url.pathname.replace('/v1/registry/', '');
				expect(path).toMatch(/^(families|subsets)\//);
				return Response.json(views.get(`${path}.json`), {
					headers: { 'X-Registry-Revision': REVISION },
				});
			}),
		);
		const load = (id: string) =>
			loadBuildSnapshot(id, {
				revision: REVISION,
				definitions: new Map(),
			});
		const snapshot = await load('alegreya-sans');
		const community = await load('metropolis');
		expect(community.family).not.toHaveProperty('content');
		expect(snapshot.subsets.latin).toEqual(views.get('subsets/latin.json'));
		const ids = [snapshot.family.id, community.family.id];
		const local = await localBuildInputs(root, ids);
		expect([...local.keys()].sort()).toEqual(ids.toSorted());
		for (const input of [snapshot, community, ...local.values()]) {
			expect(artifactIdentity(processor, input)).toBe(
				pointers[input.family.id],
			);
		}
	});

	it('rejects a directory in place of optional icon metadata', async () => {
		await using temp = await mkdtempDisposable(
			join(tmpdir(), 'registry-icons-'),
		);
		await cp(root, temp.path, { recursive: true });
		await mkdir(join(temp.path, 'families/google/abel/icons.json'));
		await expect(validateRegistry(temp.path)).rejects.toThrow('icons.json');
	});

	it('rejects non-commit snapshot revisions', () => {
		expect(
			archiveManifestSchema.safeParse({
				...archive.manifest,
				registryRevision: 'latest',
			}).success,
		).toBe(false);
	});

	it('indexes every published view by its manifest hash', () => {
		const { manifest, views, bodies } = archive;
		for (const { path, sha256 } of manifest.views) {
			expect(views.get(path), path).toBeDefined();
			if (!path.includes('/')) {
				continue;
			}
			expect(bodies.get(viewIndexKey(REVISION, path))).toHaveProperty(
				[path],
				sha256,
			);
		}
		expect(manifest).toMatchObject({
			schemaVersion: 1,
			registryRevision: REVISION,
			registry: expect.arrayContaining([
				expect.objectContaining({ path: 'upstreams.json' }),
				expect.objectContaining({ path: 'family-tags.json' }),
				expect.objectContaining({ path: 'family-overrides.json' }),
				expect.objectContaining({
					path: 'families/google-icons/material-icons/icons.json',
				}),
			]),
			sources: expect.arrayContaining([
				expect.objectContaining({
					sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
				}),
			]),
			views: expect.arrayContaining([
				expect.objectContaining({ path: 'families/abel.json' }),
				expect.objectContaining({
					path: 'families/material-icons/symbols.json',
				}),
				expect.objectContaining({ path: 'languages.json' }),
				expect.objectContaining({ path: 'taxonomy.json' }),
			]),
		});
	});

	it('archives family metadata, distribution, and source capabilities', () => {
		const { views } = archive;
		const family = familyView('abel');
		const [source] = family.sources;
		expect(family).toMatchObject({
			id: 'abel',
			classifications: ['sans-serif'],
			license: { id: 'OFL-1.1' },
			content: { 'en-US': { description: expect.any(String) } },
			distribution: {
				static: [{ weight: 400, style: 'normal', source: source.sha256 }],
			},
			previewSource: source.sha256,
		});
		const base = `/v1/registry/sources/${source.sha256}`;
		expect(family.sources).toMatchObject([
			{
				format: 'ttf',
				filename: 'Abel-Regular.ttf',
				downloadUrl: base,
				previewUrl: `${base}/preview/1.woff2`,
				capabilitiesUrl: `${base}/capabilities`,
				type: 'static',
			},
		]);
		expect(family.distribution.characters).toMatchSnapshot();
		const ibmPlexMono = familyView('ibm-plex-mono');
		expect(ibmPlexMono.previewSource).toBe(
			ibmPlexMono.distribution.static?.find(
				(variant) => variant.weight === 400 && variant.style === 'normal',
			)?.source,
		);
		const capabilities = (hash: string) =>
			RegistrySourceCapabilitiesSchema.parse(
				views.get(`sources/${hash}/capabilities.json`),
			);
		capabilities(ibmPlexMono.previewSource);
		expect(capabilities(source.sha256)).toMatchObject({
			glyphCount: source.glyphCount,
			codepointCount: source.codepointCount,
			unicodeRange: expect.stringMatching(/^U\+/),
			outline: 'glyf',
		});
		const multiSourceFamily = familyView('adwaita-sans');
		expect(multiSourceFamily.previewSource).toBe(
			multiSourceFamily.distribution.variable?.find(
				(variant) =>
					variant.axisKey === 'standard' && variant.style === 'normal',
			)?.source,
		);
		const ranges = multiSourceFamily.sources.map(
			({ sha256 }) => capabilities(sha256).unicodeRange,
		);
		expect(new Set(ranges).size).toBeGreaterThan(1);
	});

	it('publishes special-use tags, samples and language availability', () => {
		const ids = [
			'dejavu-math',
			'bravura',
			'dseg7-classic',
			'jsmath-cmr10',
			'yakuhanjp',
			'noto-color-emoji-compat-test',
		];
		expect(
			ids.map((id) => {
				const { sampleText, tags, languages } = familyView(id);
				return {
					id,
					sample: sampleText?.short,
					tags: tags.filter((tag) => tag.startsWith('special-use/')),
					hasLanguages: languages.length > 0,
				};
			}),
		).toMatchSnapshot();
	});

	it('preserves family-specific overrides, icons, and replacements', () => {
		const { views } = archive;
		const familyWithVariantOverride = familyView('alegreya-sans');
		expect(familyWithVariantOverride).toMatchObject({
			sources: expect.arrayContaining([
				expect.objectContaining({
					filename: 'AlegreyaSans-Thin.ttf',
					type: 'static',
					weight: 250,
					style: 'normal',
					declaredVariant: { weight: 100, style: 'normal' },
				}),
			]),
		});
		const obliqueFamily = familyView('nebula-sans');
		expect(obliqueFamily).toMatchObject({
			sources: expect.arrayContaining([
				expect.objectContaining({
					style: 'oblique',
					declaredVariant: expect.objectContaining({ style: 'italic' }),
				}),
			]),
		});
		const icon = familyView('material-icons');
		expect(icon.license).toMatchObject({
			id: 'Apache-2.0',
			text: expect.stringContaining('Apache License'),
		});
		expect({
			id: icon.id,
			provider: icon.provider,
			classifications: icon.classifications,
			tags: icon.tags,
			languages: icon.languages,
			sample: icon.sampleText?.short,
			symbols: icon.symbols,
		}).toMatchSnapshot();
		expect(views.get('families/metropolis.json')).toMatchObject({
			provider: 'fontsource',
			project: {
				repository: 'https://github.com/dw5/Metropolis',
				homepage: 'https://example.org/fonts/metropolis',
				donation: { name: 'Example', url: 'https://example.org/support' },
			},
			provenance: {
				type: 'github',
				repository: 'https://github.com/fontsource/font-files',
				rfn: { agreement: 'RFN-0042' },
				revision: expect.stringMatching(/^[0-9a-f]{40}$/),
			},
			sources: expect.arrayContaining([
				expect.objectContaining({
					path: expect.stringMatching(/^sources\/metropolis\/files\//),
				}),
			]),
		});
		const symbols = views.get('families/material-icons/symbols.json');
		expect(RegistryFamilySymbolsSchema.parse(symbols)).toEqual(symbols);
		const replacement = familyView('ek-mukta');
		expect(replacement).toMatchObject({
			id: 'ek-mukta',
			status: 'deprecated',
			replacedBy: 'mukta',
			deprecation: {
				retired: false,
				replacements: [{ id: 'mukta', family: 'Mukta' }],
			},
		});
	});

	it('updates successor metadata without rebuilding a retired family', async () => {
		await using temp = await mkdtempDisposable(join(tmpdir(), 'retirement-'));
		await cp(root, temp.path, { recursive: true });
		await writeJson(join(temp.path, 'deprecations.json'), {
			'ek-mukta': { retired: true, replacements: ['mukta', 'abel'] },
		});
		await expect(createArchivePlan(temp.path, REVISION)).rejects.toThrow(
			'No live artifact to retain for ek-mukta',
		);
		const live = await localBuildInputs(temp.path, 'live');
		expect(live.has('ek-mukta')).toBe(false);
		for (const [id, input] of live) {
			expect(artifactIdentity(processor, input), id).toBe(archive.pointers[id]);
		}
		expect(live.size).toBe(Object.keys(archive.pointers).length - 1);
		const replay = await localBuildInputs(temp.path, ['ek-mukta']);
		expect(replay.has('ek-mukta')).toBe(true);
		const pinned = 'b'.repeat(64);
		const result = await publishArchive(temp.path, REVISION, {
			pointers: { ...archive.pointers, 'ek-mukta': pinned },
		});
		expect(result.matrix.include).toEqual([]);
		const objects = r2.putObject.mock.calls.map(([object]) => object);
		const read = async (suffix: string): Promise<unknown> => {
			const body = await objects
				.find(({ key }) => key.endsWith(suffix))
				?.read?.();
			expect.assert(body);
			return JSON.parse(Buffer.from(body).toString());
		};
		expect(await read('/artifacts.json')).toHaveProperty('ek-mukta', pinned);
		expect(await read('/api/families.json')).toContainEqual(
			expect.objectContaining({
				id: 'ek-mukta',
				replacedBy: 'mukta',
				deprecation: {
					retired: true,
					replacements: [
						{ id: 'mukta', family: 'Mukta' },
						{ id: 'abel', family: 'Abel' },
					],
				},
			}),
		);
	});

	it('keeps the public family and language summaries compact', () => {
		const { views } = archive;
		const catalog = RegistryFamiliesSchema.parse(views.get('families.json'));
		const abel = catalog.find(({ id }) => id === 'abel');
		expect(abel).toMatchObject({
			axes: [],
			license: { id: 'OFL-1.1', url: expect.any(String) },
		});
		expect(abel).not.toHaveProperty('languages');
		expect(abel).not.toHaveProperty('variable');
		const languageCatalog = views.get('languages.json');
		expect(languageCatalog).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					id: 'fa_Arab',
					direction: 'rtl',
					sampleText: expect.any(Object),
				}),
			]),
		);
		const notoSansJp = familyView('noto-sans-jp');
		expect(notoSansJp).toMatchObject({
			previewSubset: 'japanese',
			distribution: {
				characters: {
					type: 'subsets',
					slicing: 'japanese-web',
					slicingSubset: 'japanese',
				},
			},
		});
		expect(JSON.stringify(languageCatalog)).not.toContain('requiredCodepoints');
	});

	it('plans only changed families and users of changed subsets from the last complete archive', async () => {
		const { manifest, pointers } = archive;
		const baseline = { previous: manifest, pointers };
		const unchanged = await createArchivePlan(root, 'b'.repeat(40), baseline);
		expect(unchanged.matrix).toEqual({ include: [] });
		expect(unchanged.previewSources).toEqual([]);
		expect(manifest.indexedViews).toBe(true);
		expect(
			unchanged.objects.every(({ key }) => key.startsWith('snapshots/')),
		).toBe(true);

		await using temp = await mkdtempDisposable(
			join(tmpdir(), 'archive-change-'),
		);
		const copy = temp.path;
		await cp(root, copy, { recursive: true });
		await writeFile(
			join(copy, 'families/fontsource/metropolis/description.en-US.md'),
			'New catalog copy.',
		);
		const abel = join(copy, 'families/google/abel/family.json');
		const subset = join(copy, 'subsets/japanese-web.json');
		const family = familySchema.parse(await readJson(abel));
		await writeJson(abel, { ...family, displayName: 'Abel Test' });
		const japanese = subsetDefinitionSchema.parse(await readJson(subset));
		const [first, second] = japanese.slices ?? [];
		[first.unicodeRange, second.unicodeRange] = [
			second.unicodeRange,
			first.unicodeRange,
		];
		await writeJson(subset, japanese);
		const revision = 'c'.repeat(40);
		const changed = await createArchivePlan(copy, revision, baseline);
		expect(changed.matrix).toEqual({
			include: [{ shard: 1, fonts: ['abel', 'noto-sans-jp'] }],
		});
		expect(changed.previewSources).toHaveLength(1);
		const { views } = archiveManifestSchema.parse(
			JSON.parse((await changed.manifest.read()).toString()),
		);
		const view = views.find(({ path }) => path === 'families/metropolis.json');
		expect.assert(view);
		const object = changed.objects.find(
			({ key }) => key === `views/sha256/${view.sha256}`,
		);
		expect.assert(object?.read);
		const bytes = await object.read();
		expect(hash('sha256', bytes)).toBe(view.sha256);
		expect(JSON.parse(Buffer.from(bytes).toString())).toEqual({
			...familyView('metropolis'),
			content: { 'en-US': { description: 'New catalog copy.' } },
		});
		const updated = PreparedCatalogSchema.parse(
			JSON.parse((await changed.index.read()).toString()),
		);
		r2.readPreparedCatalog.mockResolvedValue({
			pointers: updated,
			hash: changed.index.sha256,
		});
		await writeJson(join(copy, 'shard-1.json'), {
			abel: updated.abel,
			'noto-sans-jp': updated['noto-sans-jp'],
		});
		await promoteArchive(revision, copy, {
			etag: 'base',
			previous: pointers,
		});
		expect(updated.bravura).toBe(pointers.bravura);
		expect(r2.putCurrentObject).toHaveBeenCalledWith(
			expect.any(Uint8Array),
			changed.index.sha256,
			'base',
		);
	}, 30_000);

	it('does not promote a snapshot when a preview cannot be archived', async () => {
		r2.putSourcePreview.mockRejectedValueOnce(
			new Error('preview upload failed'),
		);
		await expect(publishArchive(root, REVISION)).rejects.toThrow(
			'preview upload failed',
		);
		expect(r2.putCurrentObject).not.toHaveBeenCalled();
		expect(
			r2.putObject.mock.calls.some(([object]) =>
				object.key.endsWith('/manifest.json'),
			),
		).toBe(false);
	});
});
