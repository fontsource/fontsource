import { hash } from 'node:crypto';
import {
	copyFile,
	cp,
	readdir,
	readFile,
	rm,
	writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';

import {
	loadStaticFontFixture,
	loadVariableFontFixture,
} from '@fontsource-utils/font-fixtures';
import {
	temporaryDirectory,
	writeFixture,
} from '@fontsource-utils/testing/files';
import { http, server } from '@fontsource-utils/testing/http';
import { zipSync } from 'fflate';
import { parse } from 'smol-toml';
import { assert, expect, it, onTestFinished } from 'vitest';

import {
	checkRelease,
	createRecipePolicy,
	discoverUnchanged,
	planRecipes,
	ScanError,
	stageRelease,
} from '../index.ts';
import type { ReleaseOptions } from '../src/recipe.ts';
import {
	license,
	licenseUrl,
	mockAncestry,
	mockGitHubRelease,
	mockGitHubTree,
	revision,
} from './github.ts';
import { mockRecipeRegistry } from './registry.ts';

const font = loadStaticFontFixture();
const filename = 'Example-Regular.ttf';
const fontPath = `files/${filename}`;
const zipPath = `release/fonts/ttf/${filename}`;
const entries = {
	'release/OFL.txt': license,
	'release/ofl/': Buffer.alloc(0),
	[zipPath]: font,
	'release/fonts/variable/Example[wght].ttf': loadVariableFontFixture(),
	'release/fonts/variable/OFL.txt': Buffer.from('Unselected edition'),
};

const archive = zipSync(entries);
const graphql = 'https://api.github.com/graphql';

async function readLock(path: string) {
	return parse(await readFile(path, 'utf8'));
}

async function setup() {
	const root = await temporaryDirectory('fontsource-recipe');
	mockRecipeRegistry();
	const family = join(root, 'sources/recursive');
	await writeFixture(
		root,
		'recipes/recursive.toml',
		'repository = "example/recursive"\n[fonts.recursive]\nlicense = "OFL.txt"\nfiles = ["Example-Regular.ttf"]\n',
	);
	const metadata = {
		id: 'recursive',
		family: 'Example',
		classifications: ['sans-serif'],
		primaryScript: 'Latn',
		project: { repository: 'https://github.com/example/recursive', revision },
		license: {
			id: 'OFL-1.1',
			url: licenseUrl,
			attribution: 'Example contributors',
		},
		sourceFiles: [
			{ path: fontPath, variant: { weight: 400, style: 'normal' } },
		],
	};
	await writeFixture(family, 'metadata.json', JSON.stringify(metadata));
	await writeFixture(family, 'license.txt', license);
	await writeFixture(family, 'description.en-US.md', 'Editorial text.');
	await writeFixture(family, fontPath, font);
	const lock = join(root, 'recipes/recursive.lock');
	async function run(
		options: Parameters<typeof stageRelease>[2] = {},
		check: (directory: string) => void | Promise<void> = () => {},
	) {
		const result = await stageRelease(root, 'recursive', options, check);
		const out = result.directory;
		if (out) {
			onTestFinished(() => rm(out, { recursive: true, force: true }));
		}
		return result;
	}
	async function adopt(options: ReleaseOptions = {}) {
		mockGitHubRelease(archive);
		const initial = await run(options);
		assert.isDefined(initial.directory);
		await copyFile(join(initial.directory, 'recipes/recursive.lock'), lock);
		return initial.lock;
	}
	return { root, family, metadata, lock, run, adopt };
}

const upstreamDigest =
	'af783b86c09049e104bb2e4d3df984ac2b23677d677a8593f11aa248e2314e32';

it.each(['before', 'after'])(
	'matches the complete reviewed credit file %s the OFL',
	async (position) => {
		const { root, family, run, lock } = await setup();
		const credits = Buffer.from('Original project\nAll contributors');
		const separator = Buffer.from('\n\n');
		const local = Buffer.concat(
			position === 'before'
				? [credits, separator, license]
				: [license, separator, credits],
		);
		await writeFile(join(family, 'license.txt'), local);
		const path = join(root, 'recipes/recursive.toml');
		const review = 'credits="NOTICE.txt"';
		await writeFile(path, (await readFile(path, 'utf8')) + review);
		mockGitHubRelease(zipSync({ ...entries, 'release/NOTICE.txt': credits }));
		await expect(run()).rejects.toThrow(/Review the supplementary credits/);
		const initial = await run({
			reviewCredits: async (id, url, extra) =>
				id === 'recursive' &&
				url === licenseUrl &&
				extra === credits.toString(),
		});
		assert.isDefined(initial.directory);
		await copyFile(join(initial.directory, 'recipes/recursive.lock'), lock);
		expect(initial.lock.fonts.recursive.reviewedNotice).toEqual({
			file: 'NOTICE.txt',
			upstream: upstreamDigest,
			accepted: hash('sha256', local),
		});
		expect(
			await readFile(join(initial.directory, 'sources/recursive/license.txt')),
		).toEqual(local);
		const latest = {
			tag: 'v2',
			commit: 'e'.repeat(40),
			published: '2026-02-03T00:00:00Z',
		};
		mockGitHubRelease(
			zipSync({ ...entries, 'release/NOTICE.txt': credits }),
			latest,
		);
		await expect(run({ update: true })).resolves.toMatchObject({
			families: [{ id: 'recursive' }],
		});
		for (const next of [
			archive,
			zipSync({ ...entries, 'release/elsewhere/NOTICE.txt': credits }),
			zipSync({
				...entries,
				'release/NOTICE.txt': Buffer.from('Original project'),
			}),
			zipSync({
				...entries,
				'release/NOTICE.txt': Buffer.concat([
					credits,
					Buffer.from('\nAnother credit'),
				]),
			}),
		]) {
			mockGitHubRelease(next, latest);
			await expect(run({ update: true })).rejects.toThrow(
				/attribution changed/,
			);
		}
	},
);

it('compares a configured loose license as a license even if its name resembles documentation', async () => {
	const { root, run } = await setup();
	await writeFile(
		join(root, 'recipes/recursive.toml'),
		`repository="example/recursive"
source="assets"
[fonts.recursive]
license={release="OFL-FAQ.txt",repository="OFL.txt"}
files=["${filename}"]`,
	);
	const names = [filename];
	mockGitHubRelease(font, { names });
	await expect(run()).rejects.toThrow(/Expected OFL-FAQ.txt/);
	mockGitHubRelease(font, { names, sidecars: { 'OFL-FAQ.txt': license } });
	await expect(run()).resolves.toMatchObject({
		families: [{ id: 'recursive' }],
	});
	mockGitHubRelease(font, {
		names,
		sidecars: { 'OFL-FAQ.txt': Buffer.from('Documentation') },
	});
	await expect(run()).rejects.toThrow(/changed release notice/);
});

it('requires reviewed loose credits beside the release OFL and pins their filename', async () => {
	const { root, family, run, lock } = await setup();
	const file = join(root, 'recipes/recursive.toml');
	const credits = Buffer.from('Project authors');
	const local = Buffer.concat([license, Buffer.from('\n\n'), credits]);
	await writeFile(join(family, 'license.txt'), local);
	const recipe = `repository="example/recursive"
source="assets"
[fonts.recursive]
license="OFL.txt"
files=["${filename}"]
credits="AUTHORS.txt"`;
	await writeFile(file, recipe);
	const names = [filename];
	mockGitHubRelease(font, { names, sidecars: { 'AUTHORS.txt': credits } });
	await expect(run()).rejects.toThrow(/alongside/);
	mockGitHubRelease(font, {
		names,
		sidecars: { 'AUTHORS.txt': credits, 'OFL.txt': license },
	});
	const initial = await run({ reviewCredits: async () => true });
	assert.isDefined(initial.directory);
	await copyFile(join(initial.directory, 'recipes/recursive.lock'), lock);
	await expect(run()).resolves.toMatchObject({ lock: initial.lock });
	mockGitHubRelease(font, {
		names,
		sidecars: {
			'AUTHORS.txt': Buffer.from('Different authors'),
			'OFL.txt': license,
		},
	});
	await expect(run()).rejects.toThrow(/attribution changed/);
	await writeFile(file, recipe.replace('AUTHORS.txt', 'CREDITS.txt'));
	await expect(run()).rejects.toThrow(/Reviewed notice differs/);
});

it('only accepts the reviewed notice pair and preserves all local bytes on update', async () => {
	const { root, family, run, adopt } = await setup();
	const combined = Buffer.concat([
		license,
		Buffer.from('\n\nCredits and project history\r\n'),
	]);
	await writeFile(join(family, 'license.txt'), combined);
	const path = join(root, 'recipes/recursive.toml');
	const review = 'credits="local"';
	await writeFile(path, (await readFile(path, 'utf8')) + review);
	await expect(adopt({ reviewCredits: async () => false })).rejects.toThrow(
		/Review the supplementary credits/,
	);
	await adopt({ reviewCredits: async () => true });
	const commit = 'b'.repeat(40);
	const latest = { tag: 'v2', commit, published: '2026-02-01T00:00:00Z' };
	mockGitHubRelease(archive, latest);
	const result = await run({ update: true });
	assert.isDefined(result.directory);
	expect(
		await readFile(join(result.directory, 'sources/recursive/license.txt')),
	).toEqual(combined);
	const changed = Buffer.concat([
		license,
		Buffer.from('\nCredits and project history'),
	]);
	mockGitHubRelease(
		zipSync({ ...entries, 'release/OFL.txt': changed }),
		latest,
	);
	server.use(
		http.get(licenseUrl.replace(revision, commit), () => new Response(changed)),
	);
	await expect(run({ update: true })).rejects.toThrow(/attribution changed/);
	await writeFile(join(family, 'license.txt'), license);
	await expect(run()).rejects.toThrow(/attribution changed/);
	await writeFile(path, (await readFile(path, 'utf8')).replace(review, ''));
	await expect(run()).rejects.toThrow(/Reviewed notice differs/);
});

it('pins loose release originals and refuses replacements and conflicting sidecars', async () => {
	const { root, lock, run } = await setup();
	await writeFile(
		join(root, 'recipes/recursive.toml'),
		`repository="example/recursive"
source="assets"
[fonts.recursive]
license="OFL.txt"
files=["Example-*.ttf"]`,
	);
	mockGitHubRelease(font, { names: [filename] });
	const staged = await run();
	assert.isDefined(staged.directory);
	expect(staged.lock.fonts.recursive).toMatchObject({
		source: 'assets',
		originals: { [fontPath]: hash('sha256', font) },
	});
	await copyFile(join(staged.directory, 'recipes/recursive.lock'), lock);
	expect(await run({ update: true })).toMatchObject({ unchanged: true });
	const asset = { name: filename, digest: `sha256:${hash('sha256', font)}` };
	const discover = async (nodes: unknown[]) => {
		const pin = staged.lock.fonts.recursive;
		server.use(
			http.post(graphql, () =>
				Response.json({
					data: {
						r0: {
							nameWithOwner: staged.lock.repository,
							latestRelease: {
								tagName: pin.tag,
								tagCommit: { oid: pin.revision },
								publishedAt: pin.published,
								releaseAssets: { nodes, pageInfo: { hasNextPage: false } },
							},
						},
					},
				}),
			),
		);
		return discoverUnchanged(root, ['recursive'], 'read');
	};
	expect(await discover([asset])).toEqual(new Set(['recursive']));
	for (const assets of [
		[],
		[asset, asset],
		[{ ...asset, digest: null }],
		[asset, { ...asset, name: 'Example-Italic.ttf' }],
		[asset, { name: 'AUTHORS.txt' }],
	]) {
		expect(await discover(assets)).toEqual(new Set());
	}
	mockGitHubRelease(Buffer.from('changed'), { names: [filename] });
	await expect(run({ update: true })).rejects.toThrow(
		/differs at the accepted revision/,
	);
	mockGitHubRelease(font, {
		names: [
			filename,
			...Array.from({ length: 128 }, (_, i) => `Example-${i}.ttf`),
		],
	});
	await expect(run()).rejects.toThrow(/exceed download limits/);
	mockGitHubRelease(font, { names: [filename, 'CREDITS.txt'] });
	server.use(
		http.get(
			'https://github.com/example/recursive/releases/download/v1.0/CREDITS.txt',
			() => new Response(font),
		),
	);
	await expect(run()).rejects.toThrow(/release notice/);
});

async function treeRecipe() {
	const context = await setup();
	await writeFile(
		join(context.root, 'recipes/recursive.toml'),
		`repository="example/recursive"
source="repository"
[fonts.recursive]
license="OFL.txt"
files=["fonts/ttf/Example-*.ttf"]`,
	);
	mockGitHubRelease(archive);
	return context;
}

const older = 'b'.repeat(40);
const later = 'c'.repeat(40);
const baselineFiles = { 'OFL.txt': license, [`fonts/ttf/${filename}`]: font };
async function aheadRecipe() {
	const context = await treeRecipe();
	mockGitHubRelease(archive, { commit: older });
	mockGitHubTree(baselineFiles, older);
	mockGitHubTree(baselineFiles);
	const path = join(context.root, 'recipes/recursive.toml');
	const tracked = await readFile(path, 'utf8');
	mockAncestry(older, revision);
	return { ...context, path, tracked };
}

it('plans repository checks without reading local font files and replays moved tags', async () => {
	const { root, family, run, lock } = await aheadRecipe();
	const adopted = await run();
	assert.isDefined(adopted.directory);
	await copyFile(join(adopted.directory, 'recipes/recursive.lock'), lock);
	await rm(family, { recursive: true });
	const keys = ['recursive', 'missing'];
	const replay = await planRecipes(root, keys, 'read', undefined, true);
	expect(replay).toEqual([
		{ key: 'missing', families: [], active: [], status: 'replay' },
		{
			key: 'recursive',
			families: ['recursive'],
			active: ['recursive'],
			status: 'replay',
		},
	]);
	const pin = adopted.lock.fonts.recursive;
	let oid = pin.revision;
	server.use(
		http.post(graphql, () =>
			Response.json({
				data: {
					r0: {
						nameWithOwner: adopted.lock.repository,
						latestRelease: {
							tagName: pin.tag,
							tagCommit: { oid },
							publishedAt: pin.published,
						},
					},
				},
			}),
		),
	);
	expect(await discoverUnchanged(root, keys, 'read')).toEqual(
		new Set(['recursive']),
	);
	oid = revision;
	expect(await planRecipes(root, keys, 'read')).toEqual(replay);
});

it('replays both commits without backdating provenance, then advances to a descendant release', async () => {
	const { family, lock, path, run, tracked } = await aheadRecipe();
	const adopted = await run();
	assert.isDefined(adopted.directory);
	await copyFile(join(adopted.directory, 'recipes/recursive.lock'), lock);
	const initial = await readFile(join(family, 'metadata.json'), 'utf8');
	expect(
		await readFile(
			join(adopted.directory, 'sources/recursive/metadata.json'),
			'utf8',
		),
	).toBe(initial);
	expect(adopted.lock.fonts.recursive).toMatchObject({
		tag: 'v1.0',
		revision: older,
		acceptedRevision: revision,
		originals: { [fontPath]: hash('sha256', font) },
	});
	expect(await run({ update: true })).toMatchObject({ unchanged: true });
	await writeFile(
		path,
		tracked.replace('source="repository"', 'source="assets"'),
	);
	await expect(run()).rejects.toThrow(/locked source|accepted revision/);
	await writeFile(path, tracked);
	mockGitHubTree({
		...baselineFiles,
		'fonts/NOTICE.txt': Buffer.from('Additional credits'),
	});
	await expect(run()).rejects.toThrow(/NOTICE.txt/);
	mockGitHubTree({ ...baselineFiles, 'draft/Unreleased.ttf': font });
	mockGitHubTree({ ...baselineFiles, 'old/Retired.ttf': font }, older);
	mockGitHubRelease(archive, {
		commit: later,
		tag: 'v2',
		published: '2026-02-01T00:00:00Z',
	});
	mockGitHubTree(
		{ ...baselineFiles, 'fonts/ttf/Example-Bold.ttf': font },
		later,
	);
	mockAncestry(revision, later, { status: 'diverged' });
	await expect(run({ update: true })).rejects.toThrow(/release history/);
	mockAncestry(revision, later);
	const updated = await run({ update: true });
	assert.isDefined(updated.directory);
	const pin = updated.lock.fonts.recursive;
	expect(pin).toMatchObject({ revision: later, tag: 'v2' });
	expect(pin).not.toHaveProperty('acceptedRevision');
	expect(updated.inventory).toEqual({
		added: ['v2: fonts/ttf/Example-Bold.ttf'],
		removed: ['v1.0: old/Retired.ttf'],
	});
	expect(
		JSON.parse(
			await readFile(
				join(updated.directory, 'sources/recursive/metadata.json'),
				'utf8',
			),
		),
	).toMatchObject({
		project: { revision: later },
		license: { url: licenseUrl.replace(revision, later) },
	});
	expect(await readFile(join(family, 'metadata.json'), 'utf8')).toBe(initial);
});

it('rejects unmatched original bytes, selected paths, credits and ancestry at adoption', async () => {
	const { run } = await aheadRecipe();
	mockAncestry(older, revision, { merge_base_commit: { sha: later } });
	await expect(run()).rejects.toThrow(/release history/);
	mockAncestry(older, revision);
	const changes: Record<string, Uint8Array<ArrayBuffer>>[] = [
		{ [`fonts/ttf/${filename}`]: Buffer.from('different') },
		{ 'fonts/ttf/Example-Black.ttf': font },
		{ 'OFL.txt': Buffer.concat([Buffer.from('Added credits\n'), license]) },
	];
	for (const diff of changes) {
		mockGitHubTree({ ...baselineFiles, ...diff });
		await expect(run()).rejects.toThrow(/differ between/);
	}
});

it('admits a moved original only when the selector and both governing notices still agree', async () => {
	const { path, tracked, run, lock } = await aheadRecipe();
	await writeFile(path, tracked.replace('fonts/ttf/Example-*.ttf', filename));
	const moved = { 'OFL.txt': license, [`old/${filename}`]: font };
	mockGitHubTree({ ...moved, 'old/OFL.txt': license }, older);
	const current = await run();
	assert.isDefined(current.directory);
	await copyFile(join(current.directory, 'recipes/recursive.lock'), lock);
	mockGitHubTree(
		{ ...moved, 'old/OFL.txt': Buffer.from('New credits') },
		older,
	);
	await expect(run()).rejects.toThrow(/old\/OFL.txt/);

	// Together the selectors match Regular and Bold in both trees. The new
	// selector alone would drop Regular only on the tag.
	const bold = 'fonts/ttf/Example-Bold.ttf';
	mockGitHubTree({ ...moved, [bold]: font }, older);
	mockGitHubTree({ ...baselineFiles, [bold]: font });
	await writeFile(path, tracked);
	await expect(run({ update: true })).rejects.toThrow(/differ between/);
});

it('keeps an accepted commit and its OFL URL on a same-tag selector change', async () => {
	const { path, run, lock, tracked } = await aheadRecipe();
	await writeFile(path, tracked.replace('Example-*.ttf', filename));
	const files = { ...baselineFiles, 'fonts/ttf/Example-Bold.ttf': font };
	mockGitHubTree(files, older);
	mockGitHubTree(files);
	const current = await run();
	assert.isDefined(current.directory);
	await copyFile(join(current.directory, 'recipes/recursive.lock'), lock);
	await writeFile(path, tracked);
	const update = await run({ update: true });
	assert.isDefined(update.directory);
	expect(update.families).toEqual([
		{ id: 'recursive', name: 'Example', changed: ['files/Example-Bold.ttf'] },
	]);
	expect(update.lock.fonts.recursive).toMatchObject({
		acceptedRevision: revision,
		revision: older,
	});
	expect(
		JSON.parse(
			await readFile(
				join(update.directory, 'sources/recursive/metadata.json'),
				'utf8',
			),
		),
	).toMatchObject({ project: { revision }, license: { url: licenseUrl } });
});

it('selects only scoped Git blobs and reports unselected changes without downloading them', async () => {
	const { root, lock, run } = await treeRecipe();
	const initial = { 'OFL.txt': license, [`fonts/ttf/${filename}`]: font };
	mockGitHubTree(initial);
	const staged = await run();
	assert.isDefined(staged.directory);
	expect(staged.lock.fonts.recursive).toMatchObject({
		source: 'repository',
		revision,
		originals: { [fontPath]: hash('sha256', font) },
	});
	await copyFile(join(staged.directory, 'recipes/recursive.lock'), lock);
	const commit = 'b'.repeat(40);
	mockGitHubRelease(archive, {
		tag: 'v2',
		commit,
		published: '2026-02-01T00:00:00Z',
	});
	mockAncestry(revision, commit);
	const other = 'fonts/display/Credit-Bold.ttf';
	mockGitHubTree(initial, commit, {
		extra: [other, 'fonts/display/OFL.txt'].map((path) => ({
			path,
			size: 200_000_000,
			mode: '100644',
			sha: revision,
			type: 'blob',
		})),
	});
	const update = await run({ update: true });
	expect(update.inventory).toEqual({ added: [`v2: ${other}`], removed: [] });
	expect(update.lock.fonts.recursive.revision).toBe(commit);
	expect(await readFile(join(root, 'sources/recursive/license.txt'))).toEqual(
		license,
	);
});

it('keeps sibling inventory paths distinct and checks shared and nested notices independently', async () => {
	const { root, metadata, family, lock, run } = await treeRecipe();
	const ids = ['recursive', 'sibling'];
	const recipe = ['repository="example/recursive"', 'source="repository"'];
	const files: Record<string, Uint8Array<ArrayBuffer>> = { 'OFL.txt': license };
	for (const id of ids) {
		const path = join(root, 'sources', id);
		if (path !== family) {
			await cp(family, path, { recursive: true });
		}
		const notice = `${id}/OFL.txt`;
		await writeFile(
			join(path, 'metadata.json'),
			JSON.stringify({
				...metadata,
				id,
				license: {
					...metadata.license,
					url: licenseUrl.replace('OFL.txt', notice),
				},
			}),
		);
		recipe.push(
			`[fonts.${id}]`,
			`license="${notice}"`,
			`files=["fonts/${filename}"]`,
		);
		files[notice] = license;
		files[`${id}/fonts/${filename}`] = font;
	}
	await writeFile(join(root, 'recipes/recursive.toml'), recipe.join('\n'));
	mockGitHubTree(files);
	let read = 0;
	server.use(
		http.get(licenseUrl, () => {
			read++;
			return new Response(license);
		}),
	);
	const current = await run();
	assert.isDefined(current.directory);
	expect(read).toBe(1);
	await copyFile(join(current.directory, 'recipes/recursive.lock'), lock);
	const commit = 'b'.repeat(40);
	mockGitHubRelease(archive, {
		tag: 'v2',
		commit,
		published: '2026-02-01T00:00:00Z',
	});
	mockAncestry(revision, commit);
	const next = {
		...files,
		'recursive/fonts/Bold.ttf': font,
		'sibling/fonts/Bold.ttf': font,
	};
	mockGitHubTree(next, commit);
	expect((await run({ update: true })).inventory?.added).toEqual([
		'v2: recursive/fonts/Bold.ttf',
		'v2: sibling/fonts/Bold.ttf',
	]);
	mockGitHubTree(
		{ ...next, 'sibling/fonts/NOTICE.txt': Buffer.from('Added credits') },
		commit,
	);
	const errors: string[] = [];
	const partial = await run({
		update: true,
		onFailure: (id, error) => errors.push(`${id}: ${error}`),
	});
	expect(partial.families).toMatchObject([{ id: 'recursive' }]);
	expect(errors).toEqual([expect.stringMatching(/^sibling: .*NOTICE\.txt/)]);
	assert.isDefined(partial.directory);
	await copyFile(join(partial.directory, 'recipes/recursive.lock'), lock);
	await cp(join(partial.directory, 'sources/recursive'), family, {
		recursive: true,
	});
	mockGitHubTree(next, commit);
	let latestReads = 0;
	server.use(
		http.get(licenseUrl.replace(revision, commit), () => {
			latestReads++;
			return new Response(license);
		}),
	);
	expect((await run({ update: true })).families).toMatchObject([
		{ id: 'sibling' },
	]);
	expect(latestReads).toBe(1);
});

it('requires a complete tree at the pinned commit and verifies the downloaded Git blob', async () => {
	const { run } = await treeRecipe();
	const path = `fonts/ttf/${filename}`;
	const files = { 'OFL.txt': license, [path]: font };
	mockGitHubTree(files, revision, { truncated: true });
	await expect(run()).rejects.toThrow(/truncated/);
	mockGitHubTree(files, revision, { sha: 'b'.repeat(40) });
	await expect(run()).rejects.toThrow(/resolved commit/);
	mockGitHubTree(files);
	server.use(
		http.get(
			licenseUrl.replace('OFL.txt', path),
			() => new Response(Buffer.alloc(font.length)),
		),
	);
	await expect(run()).rejects.toThrow(/Git blob differs/);
});

it.each([
	['link', { path: 'fonts/OFL.txt', mode: '120000' }, /unsupported/],
	[
		'submodule',
		{ path: 'fonts/vendor', mode: '160000', type: 'commit' },
		/unsupported/,
	],
	['duplicate', { path: 'OFL.txt' }, /duplicate/],
	['unsafe path', { path: 'other/../OFL.txt' }, /Unsafe/],
	[
		'executable',
		{ path: 'fonts/ttf/Example-Bold.ttf', mode: '100755' },
		/Unsafe/,
	],
	[
		'large download',
		{ path: 'fonts/ttf/Example-Bold.ttf', size: 128 * 1024 * 1024 },
		/download limits/,
	],
	[
		'oversized notice',
		{ path: 'fonts/LICENSE', size: 1024 * 1024 + 1 },
		/notice exceeds/,
	],
] as const)(
	'rejects a %s in a repository tree',
	async (_case, item, reason) => {
		const { run } = await treeRecipe();
		mockGitHubTree(
			{ 'OFL.txt': license, [`fonts/ttf/${filename}`]: font },
			revision,
			{
				extra: [
					{ mode: '100644', type: 'blob', size: 1, sha: revision, ...item },
				],
			},
		);
		await expect(run()).rejects.toThrow(reason);
	},
);

it('checks ancestor notices even above a nested repository license', async () => {
	const { root, family, metadata, run } = await treeRecipe();
	const recipe = join(root, 'recipes/recursive.toml');
	await writeFile(
		recipe,
		(await readFile(recipe, 'utf8')).replace(
			'license="OFL.txt"',
			'license="pkg/OFL.txt"',
		),
	);
	metadata.license.url = licenseUrl.replace('OFL.txt', 'pkg/OFL.txt');
	await writeFile(join(family, 'metadata.json'), JSON.stringify(metadata));
	const files = { 'pkg/OFL.txt': license, [`pkg/fonts/ttf/${filename}`]: font };
	mockGitHubTree({ ...files, 'LICENSE.txt': license });
	await expect(run()).resolves.toMatchObject({
		families: [{ id: 'recursive' }],
	});
	for (const path of [
		'NOTICE',
		'pkg/fonts/AUTHORS.txt',
		'pkg/fonts/ttf/OFL.txt',
	]) {
		mockGitHubTree({ ...files, [path]: Buffer.from('New credits') });
		await expect(run()).rejects.toThrow(
			`Additional or changed repository notice: ${path}`,
		);
	}
});

it.each([
	'tag="v1.0"',
	'trackFromAccepted=true',
	'source="github-tree"',
	'source="gitlab-gnome"',
	'license="OFL.txt"',
	'repositoryLicense="OFL.txt"',
])('rejects obsolete repository setting %s', async (setting) => {
	const { root, run } = await setup();
	const path = join(root, 'recipes/recursive.toml');
	await writeFile(path, `${setting}\n${await readFile(path, 'utf8')}`);
	await expect(run()).rejects.toThrow();
});

it('requires each sibling to name its own license', async () => {
	const { root, run } = await setup();
	const path = join(root, 'recipes/recursive.toml');
	await writeFile(
		path,
		`${await readFile(path, 'utf8')}\n[fonts.sibling]\nfiles=["Example.ttf"]`,
	);
	await expect(run()).rejects.toThrow(/license/);
});

it('replays credit files covered by an accepted ZIP but stops if they change', async () => {
	const { root, run, adopt, lock } = await setup();
	const path = join(root, 'recipes/recursive.toml');
	const config = await readFile(path, 'utf8');
	const choose = (selector: string) =>
		writeFile(path, config.replace(filename, selector));
	await choose('fonts/ttf/*.ttf');
	await adopt();
	const zip = zipSync({
		...entries,
		'release/other/Example-Regular.ttf': font,
		'release/fonts/AUTHORS.txt': Buffer.from('Accepted authors'),
	});
	const checksum = mockGitHubRelease(zip);
	// Simulate a historical lock that predates credit sidecar detection.
	await writeFile(
		lock,
		(await readFile(lock, 'utf8')).replace(hash('sha256', archive), checksum),
	);
	await expect(run({ update: true })).resolves.toMatchObject({
		unchanged: true,
	});
	await choose('fonts/ttf/Example-Regular.ttf');
	await expect(run({ update: true })).resolves.toMatchObject({
		families: [{ id: 'recursive' }],
	});
	await choose('other/*.ttf');
	await expect(run({ update: true })).rejects.toThrow(/changed attribution/);
	await choose('fonts/ttf/*.ttf');
	mockGitHubRelease(archive, {
		tag: 'v2',
		commit: 'b'.repeat(40),
		published: '2026-02-01T00:00:00Z',
	});
	await expect(run({ update: true })).rejects.toThrow(/changed attribution/);
});

it('pins the selected originals and replays the release without changing the checkout', async () => {
	const { lock, run, family } = await setup();
	const sha256 = mockGitHubRelease(archive);
	const initial = await run();
	expect(initial.lock.fonts.recursive).toMatchObject({
		revision,
		tag: 'v1.0',
		sha256,
		asset: 'recursive-1.0.zip',
		originals: { [fontPath]: hash('sha256', font) },
	});
	await expect(readFile(lock)).rejects.toMatchObject({ code: 'ENOENT' });
	assert.isDefined(initial.directory);
	await copyFile(join(initial.directory, 'recipes/recursive.lock'), lock);
	const replay = await run();
	expect(replay.lock).toEqual(initial.lock);
	assert.isDefined(replay.directory);
	const candidate = join(replay.directory, 'sources/recursive');
	expect(await readdir(join(candidate, 'files'))).toEqual([filename]);
	for (const path of [
		fontPath,
		'metadata.json',
		'description.en-US.md',
		'license.txt',
	]) {
		expect(await readFile(join(candidate, path))).toEqual(
			await readFile(join(family, path)),
		);
	}

	mockGitHubRelease(archive, { pinned: true, commit: 'b'.repeat(40) });
	await expect(run()).rejects.toThrow(/changed/);
	mockGitHubRelease(zipSync({ ...entries, README: license }), { pinned: true });
	await expect(run()).rejects.toThrow(/changed/);
	expect(await readLock(lock)).toEqual(initial.lock);
});

it('rejects moved or older releases and skips unchanged inputs', async () => {
	const { run, lock, adopt } = await setup();
	await expect(run({ update: true })).rejects.toThrow(/accepted lock/);
	const accepted = await adopt();
	const unchanged = { unchanged: true, lock: accepted };
	await expect(run({ update: true })).resolves.toEqual(unchanged);
	mockGitHubRelease(archive, {
		tag: 'v1.0-reissued',
		published: '2026-02-01T00:00:00Z',
	});
	await expect(run({ update: true })).resolves.toEqual(unchanged);
	// Even a newer release with identical contents must not hide a moved pin.
	mockGitHubRelease(archive, { pinned: true, commit: 'b'.repeat(40) });
	await expect(run({ update: true })).rejects.toThrow(/v1\.0 changed/);
	mockGitHubRelease(zipSync({ ...entries, README: license }));
	await expect(run({ update: true })).rejects.toThrow(/changed/);
	mockGitHubRelease(archive, { pinned: true });
	mockGitHubRelease(archive, { tag: 'old', published: '2025-01-01T00:00:00Z' });
	await expect(run({ update: true })).rejects.toThrow(/older/);
	expect(await readLock(lock)).toEqual(accepted);
});

it('stages only the new original and provenance, preserving curated metadata and the accepted lock', async () => {
	const { run, lock, metadata, family, adopt } = await setup();
	const accepted = await adopt();
	const commit = 'c'.repeat(40);
	const updated = Buffer.concat([font, Buffer.alloc(4)]);
	mockGitHubRelease(zipSync({ ...entries, [zipPath]: updated }), {
		tag: '2026-r2',
		commit,
		published: '2026-03-01T00:00:00Z',
	});
	const original = join(family, fontPath);
	await writeFile(original, updated);
	await expect(run({ update: true })).rejects.toThrow(
		/Accepted originals differ/,
	);
	await writeFile(original, font);
	const result = await run({ update: true });
	assert.isDefined(result.directory);
	expect(result.families).toEqual([
		{ id: 'recursive', name: 'Example', changed: [fontPath] },
	]);
	const candidate = join(result.directory, 'sources/recursive');
	expect(await readdir(join(candidate, 'files'))).toEqual([filename]);
	expect(await readFile(join(candidate, fontPath))).toEqual(updated);
	expect(await readFile(join(candidate, 'description.en-US.md'), 'utf8')).toBe(
		'Editorial text.',
	);
	expect(
		JSON.parse(await readFile(join(candidate, 'metadata.json'), 'utf8')),
	).toEqual({
		...metadata,
		project: { ...metadata.project, revision: commit },
		license: { ...metadata.license, url: licenseUrl.replace(revision, commit) },
	});
	const proposed = await readLock(
		join(result.directory, 'recipes/recursive.lock'),
	);
	expect(proposed).toMatchObject({
		fonts: {
			recursive: {
				tag: '2026-r2',
				revision: commit,
				originals: { [fontPath]: hash('sha256', updated) },
			},
		},
	});
	expect(await readLock(lock)).toEqual(accepted);
	expect(await readFile(original)).toEqual(Buffer.from(font));
});

it('reconciles scoped selectors on an accepted ZIP and replays the changed file list', async () => {
	const { root, run, lock, family } = await setup();
	const added = 'Example[wdth,wght].ttf';
	const zip = zipSync({
		...entries,
		[`release/fonts/ttf/${added}`]: loadVariableFontFixture(),
		[`release/extra/${added}`]: font,
	});
	mockGitHubRelease(zip);
	const initial = await run();
	assert.isDefined(initial.directory);
	await copyFile(join(initial.directory, 'recipes/recursive.lock'), lock);
	const recipe = join(root, 'recipes/recursive.toml');
	await writeFile(
		recipe,
		'repository = "example/recursive"\n[fonts.recursive]\nlicense = "OFL.txt"\nfiles = ["fonts/ttf/*.ttf"]',
	);
	await expect(run()).rejects.toThrow(/Locked selectors/);
	const result = await run({ update: true });
	assert.isDefined(result.directory);
	const output = join(result.directory, 'sources/recursive');
	expect(await readdir(join(output, 'files'))).toEqual([filename, added]);
	const data = JSON.parse(
		await readFile(join(output, 'metadata.json'), 'utf8'),
	);
	expect(data).toHaveProperty('sourceFiles', [
		{ path: fontPath, variant: { weight: 400, style: 'normal' } },
		{ path: `files/${added}` },
	]);
	await cp(result.directory, root, { recursive: true });
	expect((await run()).lock).toEqual(result.lock);
	await writeFile(
		recipe,
		'repository = "example/recursive"\n[fonts.recursive]\nlicense = "OFL.txt"\nfiles = ["fonts/ttf/Example[wdth,wght].ttf"]',
	);
	const remove = await run({ update: true });
	assert.isDefined(remove.directory);
	expect(
		await readdir(join(remove.directory, 'sources/recursive/files')),
	).toEqual([added]);
	expect(Object.keys(remove.lock.fonts.recursive.originals)).toEqual([
		`files/${added}`,
	]);
	expect(await readdir(join(family, 'files'))).toEqual([filename, added]);
	await writeFile(
		recipe,
		'repository = "example/recursive"\n[fonts.recursive]\nlicense = "OFL.txt"\nfiles = ["missing*.ttf"]',
	);
	await expect(run({ update: true })).rejects.toThrow(/No matching/);
});

it('reports new upstream files separately from selected additions and removals', async () => {
	const { root, run, lock, family, adopt } = await setup();
	await adopt();
	const recipe = join(root, 'recipes/recursive.toml');
	const glob = 'fonts/ttf/Example-*.ttf';
	await writeFile(
		recipe,
		(await readFile(recipe, 'utf8')).replace(filename, glob),
	);
	const scoped = await run({ update: true });
	assert.isDefined(scoped.directory);
	expect(scoped.lock.fonts.recursive.selectors).toEqual([glob]);
	expect(
		await readFile(join(scoped.directory, 'sources/recursive/metadata.json')),
	).toEqual(await readFile(join(family, 'metadata.json')));
	await copyFile(join(scoped.directory, 'recipes/recursive.lock'), lock);
	mockGitHubRelease(
		zipSync({
			'release/OFL.txt': license,
			'release/fonts/ttf/Example-Bold.ttf': font,
			'release/fonts/ttf/ExampleDisplay-Regular.ttf': font,
			'release/fonts/ttf/alternate/Example-Bold.ttf': font,
			'release/fonts/variable/Example[wght].ttf': font,
			'release/Credit-Bold.otf': font,
		}),
		{ tag: 'next', published: '2026-02-01T00:00:00Z', commit: 'b'.repeat(40) },
	);
	const result = await run({ update: true });
	assert.isDefined(result.directory);
	expect(result.inventory?.added.sort()).toEqual([
		'recursive-1.0.zip: Credit-Bold.otf',
		'recursive-1.0.zip: fonts/ttf/Example-Bold.ttf',
		'recursive-1.0.zip: fonts/ttf/ExampleDisplay-Regular.ttf',
		'recursive-1.0.zip: fonts/ttf/alternate/Example-Bold.ttf',
	]);
	expect(result.inventory?.removed).toEqual([
		`recursive-1.0.zip: fonts/ttf/${filename}`,
	]);
	expect(
		await readdir(join(result.directory, 'sources/recursive/files')),
	).toEqual(['Example-Bold.ttf']);
});

it.each([
	['different', Buffer.from('Other credits'), /Nested license/],
	['malformed', Buffer.from([0xff]), /Nested license/],
	['oversized', Buffer.alloc(1024 * 1024 + 1), /notice exceeds size limit/],
] as const)(
	'isolates a %s nested license within a shared ZIP',
	async (_, extra, reason) => {
		const { root, family, metadata, run, adopt } = await setup();
		const sibling = join(root, 'sources/sibling');
		await cp(family, sibling, { recursive: true });
		await writeFile(
			join(sibling, 'metadata.json'),
			JSON.stringify({ ...metadata, id: 'sibling' }),
		);
		const recipe = join(root, 'recipes/recursive.toml');
		await writeFile(
			recipe,
			`repository="example/recursive"
[fonts.recursive]
license="OFL.txt"
files=["Example-Regular.ttf"]
[fonts.sibling]
license="OFL.txt"
files=["Example-Regular.ttf"]`,
		);
		const previous = await adopt();
		await writeFile(
			recipe,
			(await readFile(recipe, 'utf8')).replace(
				'Example-Regular.ttf',
				'variable/*.ttf',
			),
		);
		mockGitHubRelease(
			zipSync({
				'OFL.txt': license,
				'regular/Example-Regular.ttf': font,
				'variable/OFL.txt': extra,
				'variable/Other.ttf': font,
			}),
			{
				tag: 'next',
				published: '2026-02-01T00:00:00Z',
				commit: 'c'.repeat(40),
			},
		);
		const errors: { id: string; message: string }[] = [];
		const result = await run({
			update: true,
			onFailure: (id, error) => errors.push({ id, message: String(error) }),
		});
		assert.isDefined(result.directory);
		expect(errors).toEqual([
			{ id: 'recursive', message: expect.stringMatching(reason) },
		]);
		expect(result.lock.fonts.recursive).toEqual(previous.fonts.recursive);
		expect(result.lock.fonts.sibling.tag).toBe('next');
		expect(await readdir(join(result.directory, 'sources'))).toEqual([
			'sibling',
		]);
	},
);

it('keeps independent pins for two ZIPs and reports a failed sibling without staging it', async () => {
	const { root, family, metadata, run, lock } = await setup();
	const sibling = join(root, 'sources/sibling');
	await cp(family, sibling, { recursive: true });
	await writeFile(
		join(sibling, 'metadata.json'),
		JSON.stringify({ ...metadata, id: 'sibling' }),
	);
	await writeFile(
		join(root, 'recipes/recursive.toml'),
		`repository="example/recursive"
asset="first*.zip"
[fonts.recursive]
license="OFL.txt"
files=["Example-Regular.ttf"]
[fonts.sibling]
license="OFL.txt"
asset="second*.zip"
files=["Example-Regular.ttf"]`,
	);
	mockGitHubRelease(archive, { names: ['first.zip', 'second.zip'] });
	server.use(
		http.get(
			'https://github.com/example/recursive/releases/download/v1.0/second.zip',
			() => new Response(archive),
		),
	);
	const initial = await run();
	assert.isDefined(initial.directory);
	expect(initial.lock.fonts.sibling).toMatchObject({ asset: 'second.zip' });
	await copyFile(join(initial.directory, 'recipes/recursive.lock'), lock);
	const path = join(root, 'recipes/recursive.toml');
	await writeFile(
		path,
		(await readFile(path, 'utf8')).replace('first*.zip', 'renamed*.zip'),
	);
	mockGitHubRelease(archive, {
		// The bytes and revision are unchanged, but the previous name no
		// longer matches the edited selector. The replacement must replay.
		names: ['renamed.zip'],
		tag: 'next',
		published: '2026-02-01T00:00:00Z',
	});
	const errors: string[] = [];
	expect(
		await checkRelease(root, 'recursive', () => {}, {
			onUpdate: async ({ directory, accepted, proposed, families }) => {
				expect(families.map(({ id }) => id)).toEqual(['recursive']);
				expect(await readdir(join(directory, 'sources'))).toEqual([
					'recursive',
				]);
				expect(proposed.fonts.sibling).toEqual(accepted.fonts.sibling);
				expect(proposed.fonts.recursive).toMatchObject({
					tag: 'next',
					asset: 'renamed.zip',
				});
				await copyFile(join(directory, 'recipes/recursive.lock'), lock);
			},
			onFailure: (id, error) => errors.push(`${id}: ${String(error)}`),
		}),
	).toBe('next');
	expect(errors).toEqual([
		expect.stringContaining(
			'sibling: Error: example/recursive@next: expected one ZIP',
		),
	]);
	expect((await run()).lock).toEqual(await readLock(lock));
});

it('checks the pin and a new release without retaining either candidate or changing the lock', async () => {
	const { root, lock, adopt } = await setup();
	const checked = new Map<string, string>();
	const proposals: string[] = [];
	const check = (proposalsOnly = false) =>
		checkRelease(
			root,
			'recursive',
			async (directory) => {
				const data: { project: { revision: string } } = JSON.parse(
					await readFile(join(directory, 'metadata.json'), 'utf8'),
				);
				checked.set(data.project.revision, directory);
			},
			{
				token: 'read-only-test',
				batch: proposalsOnly
					? { active: ['recursive'], incremental: true }
					: undefined,
				onUpdate: async ({ directory, accepted, proposed }) => {
					expect(accepted.fonts.recursive.tag).toBe('v1.0');
					proposals.push(proposed.fonts.recursive.tag);
					expect(
						await readLock(join(directory, 'recipes/recursive.lock')),
					).toEqual(proposed);
				},
			},
		);
	await expect(check()).rejects.toThrow(/Missing accepted lock/);
	const accepted = await adopt();
	const commit = 'c'.repeat(40);
	mockGitHubRelease(
		zipSync({ ...entries, [zipPath]: Buffer.concat([font, Buffer.alloc(4)]) }),
		{
			tag: 'next',
			commit,
			published: '2026-02-01T00:00:00Z',
		},
	);
	server.use(
		http.get('*', ({ request }) => {
			expect(request.headers.get('authorization')).toBe(
				new URL(request.url).hostname === 'api.github.com'
					? 'Bearer read-only-test'
					: null,
			);
		}),
	);
	await expect(check()).resolves.toBe('next');
	expect(proposals).toEqual(['next']);
	expect([...checked.keys()].sort()).toEqual([revision, commit]);
	for (const source of checked.values()) {
		await expect(readdir(source)).rejects.toMatchObject({ code: 'ENOENT' });
	}
	checked.clear();
	await expect(check(true)).resolves.toBe('next');
	expect([...checked.keys()]).toEqual([commit]);
	mockGitHubRelease(archive, { pinned: true, commit: 'e'.repeat(40) });
	await expect(check(true)).rejects.toThrow(/changed/);
	expect(await readLock(lock)).toEqual(accepted);
});

it.each([429, 403])(
	'distinguishes rate limits from a broken recipe (HTTP %i)',
	async (status) => {
		const { root, adopt } = await setup();
		await adopt();
		server.use(
			http.get(
				'https://api.github.com/*',
				() => new Response(null, { status, headers: { 'retry-after': '60' } }),
			),
		);
		await expect(
			checkRelease(root, 'recursive', () => {}),
		).rejects.toBeInstanceOf(ScanError);
	},
);

it.each(['truncated', 'missing'] as const)(
	'stops checks and discovery on %s registry data',
	async (problem) => {
		const { root, adopt } = await setup();
		await adopt();
		mockRecipeRegistry(problem);
		await expect(
			checkRelease(root, 'recursive', () => {}),
		).rejects.toBeInstanceOf(ScanError);
		await expect(
			discoverUnchanged(root, ['recursive'], 'token'),
		).rejects.toBeInstanceOf(ScanError);
	},
);

it('checks ownership in batches and reads truncated records at the pinned revision', async () => {
	mockRecipeRegistry('active');
	const lookup = () => createRecipePolicy('token')(['example', 'recursive']);
	const f0 = { isTruncated: false, text: '{"status":"deprecated"}' };
	server.use(
		http.post(graphql, () =>
			Response.json({
				data: {
					repository: {
						f0,
						f1: { isTruncated: true, text: '{"status":"deprecated"}' },
					},
				},
			}),
		),
	);
	const updates = await lookup();
	expect(updates.active.has('recursive')).toBe(true);
	expect(updates.paused.has('example')).toBe(true);
	server.use(
		http.post(graphql, () => Response.json({ data: { repository: { f0 } } })),
	);
	await expect(lookup()).rejects.toBeInstanceOf(ScanError);
});

it('skips Google and deprecated families without contacting upstream or reading removed sources', async () => {
	const { root, family, adopt, run } = await setup();
	const lock = await adopt();
	await rm(family, { recursive: true });
	server.resetHandlers();
	mockRecipeRegistry('google');
	const check = () => checkRelease(root, 'recursive', () => {});
	await expect(check()).resolves.toBeUndefined();
	await expect(
		checkRelease(root, 'recursive', () => {}, {
			batch: { active: ['recursive'], incremental: true },
		}),
	).rejects.toThrow(ScanError);
	expect(await discoverUnchanged(root, ['recursive'], 'token')).toEqual(
		new Set(),
	);
	mockRecipeRegistry('held');
	await expect(check()).resolves.toBeUndefined();
	mockRecipeRegistry('deprecated');
	await expect(check()).resolves.toBeUndefined();
	expect(await run({ update: true })).toEqual({ lock, unchanged: true });
});

it('advances an active sibling alone and replays the older pin when Google withdraws', async () => {
	const { root, family, metadata, adopt, lock } = await setup();
	const sibling = join(root, 'sources/sibling');
	await cp(family, sibling, { recursive: true });
	await writeFile(
		join(sibling, 'metadata.json'),
		JSON.stringify({ ...metadata, id: 'sibling' }),
	);
	await writeFile(
		join(root, 'recipes/recursive.toml'),
		'repository = "example/recursive"\n[fonts.recursive]\nlicense = "OFL.txt"\nfiles = ["Example-Regular.ttf"]\n[fonts.sibling]\nlicense = "OFL.txt"\nfiles = ["Example-Regular.ttf"]\n',
	);
	const original = await adopt();
	mockRecipeRegistry('google');
	const commit = 'b'.repeat(40);
	mockGitHubRelease(archive, {
		tag: 'next',
		commit,
		published: '2026-02-01T00:00:00Z',
	});
	async function accept(expected: string[]) {
		return checkRelease(root, 'recursive', () => {}, {
			onUpdate: async ({ directory, proposed, families }) => {
				expect(Object.keys(proposed.fonts)).toEqual(['recursive', 'sibling']);
				expect(families.map(({ id }) => id)).toEqual(expected);
				expect((await readdir(join(directory, 'sources'))).sort()).toEqual(
					expected,
				);
				await cp(join(directory, 'sources'), join(root, 'sources'), {
					recursive: true,
				});
				await copyFile(join(directory, 'recipes/recursive.lock'), lock);
			},
		});
	}
	expect(await accept(['sibling'])).toBe('next');
	expect(await readLock(lock)).toMatchObject({
		fonts: { recursive: { ...original.fonts.recursive, retained: true } },
	});
	expect(
		JSON.parse(await readFile(join(family, 'metadata.json'), 'utf8')),
	).toHaveProperty('project.revision', revision);
	mockRecipeRegistry();
	await expect(accept([])).resolves.toBeUndefined();
	mockRecipeRegistry('active');
	const acceptedLock = await readFile(lock, 'utf8');
	await writeFile(
		lock,
		acceptedLock.replace(
			original.fonts.recursive.published,
			'2027-01-01T00:00:00Z',
		),
	);
	await expect(accept([])).rejects.toThrow(/changed/);
	await writeFile(lock, acceptedLock);
	expect(await discoverUnchanged(root, ['recursive'], 'token')).toEqual(
		new Set(),
	);
	mockGitHubRelease(archive, { pinned: true, commit: 'c'.repeat(40) });
	await expect(accept([])).rejects.toThrow(/v1.0 changed/);
	mockGitHubRelease(archive, { pinned: true });
	expect(await accept(['recursive'])).toBe('next');
	expect(await readLock(lock)).not.toHaveProperty('fonts.recursive.retained');
	expect(
		JSON.parse(await readFile(join(family, 'metadata.json'), 'utf8')),
	).toHaveProperty('project.revision', commit);
	await expect(
		checkRelease(root, 'recursive', () => {}),
	).resolves.toBeUndefined();
});

it('only skips complete matching GitHub releases during discovery', async () => {
	const { root, adopt } = await setup();
	const accepted = await adopt();
	const lock = accepted.fonts.recursive;
	assert('asset' in lock);
	const asset = { name: lock.asset, digest: `sha256:${lock.sha256}` };
	const release = {
		tagName: lock.tag,
		tagCommit: { oid: lock.revision },
		publishedAt: lock.published,
		releaseAssets: { nodes: [asset], pageInfo: { hasNextPage: false } },
	};
	function discover(latestRelease: unknown) {
		server.use(
			http.post(graphql, () =>
				Response.json({
					data: { r0: { nameWithOwner: accepted.repository, latestRelease } },
				}),
			),
		);
		return discoverUnchanged(root, ['recursive', 'missing'], 'read');
	}
	expect(await discover(release)).toEqual(new Set(['recursive']));
	for (const changed of [
		null,
		{ ...release, tagName: 'next' },
		{ ...release, tagCommit: { oid: 'moved' } },
		{
			...release,
			releaseAssets: {
				...release.releaseAssets,
				nodes: [{ ...asset, digest: null }],
			},
		},
		{
			...release,
			releaseAssets: {
				...release.releaseAssets,
				pageInfo: { hasNextPage: true },
			},
		},
	]) {
		expect(await discover(changed)).toEqual(new Set());
	}
	const path = join(root, 'recipes/recursive.toml');
	await writeFile(
		path,
		(await readFile(path, 'utf8')).replace(filename, 'fonts/ttf/Example-*.ttf'),
	);
	expect(await discover(release)).toEqual(new Set());
});

it('stops a scan when GitHub denies access to the release', async () => {
	const { root, adopt } = await setup();
	await adopt();
	server.use(
		http.get(
			'https://api.github.com/*',
			() => new Response(null, { status: 403 }),
		),
	);
	await expect(
		checkRelease(root, 'recursive', () => {}, { token: 'token' }),
	).rejects.toBeInstanceOf(ScanError);
});

it.each([
	['expired token', new Response(null, { status: 401 })],
	[
		'denied repository',
		Response.json({
			data: { r0: null },
			errors: [{ type: 'FORBIDDEN', message: 'denied' }],
		}),
	],
	[
		'exhausted quota',
		Response.json({
			data: { r0: null },
			errors: [{ type: 'RATE_LIMITED', message: 'limit' }],
		}),
	],
] as const)(
	'stops discovery on %s even with partial results',
	async (_, response) => {
		const { root, adopt } = await setup();
		await adopt();
		server.use(http.post(graphql, () => response.clone()));
		await expect(
			discoverUnchanged(root, ['recursive'], 'token'),
		).rejects.toBeInstanceOf(ScanError);
	},
);

it('reports broken latest assets even when the pinned release still replays', async () => {
	const { root, lock, adopt } = await setup();
	const accepted = await adopt();
	mockGitHubRelease(archive, { names: ['one.zip', 'two.zip'] });
	mockGitHubRelease(archive, { pinned: true });
	await expect(checkRelease(root, 'recursive', () => {})).rejects.toThrow(
		/expected one ZIP/,
	);
	expect(await readLock(lock)).toEqual(accepted);
});

it('rejects repository transfers and ambiguous assets', async () => {
	const { run } = await setup();
	mockGitHubRelease(archive, { repository: 'other/recursive' });
	await expect(run()).rejects.toThrow(/Release repository differs/);
	mockGitHubRelease(archive, { names: ['first.zip', 'second.zip'] });
	await expect(run()).rejects.toThrow(/one ZIP/);
});

it.each([
	['release/NOTICE/', Buffer.from('Hidden credit'), /Nonempty ZIP directory/],
	['../outside.ttf', font, /Unsafe/],
	['release/./NOTICE', license, /Unsafe/],
	[`release/more/${filename}`, font, /Ambiguous filename/],
	['release/fonts/ttf/OFL.txt', Buffer.from('Other credits'), /Nested license/],
	['release/NOTICE', Buffer.from('Extra credits'), /Additional license notice/],
	[
		'release/OFL-FAQ.txt',
		Buffer.from('OFL FAQ - Frequently Asked Questions\nNew terms'),
		/Additional license notice/,
	],
	[
		'release/AUTHORS.txt',
		Buffer.from('Separate credits'),
		/Additional license notice/,
	],
	['COPYRIGHT', license, /Additional license notice/],
	[
		'release/OFL.txt',
		Buffer.alloc(1024 * 1024 + 1),
		/notice exceeds size limit/,
	],
	[
		'release/OFL.txt',
		Buffer.concat([Buffer.from('\uFEFF'), license]),
		/Bundled license differs/,
	],
	[
		'release/OFL.txt',
		Buffer.concat([license, Buffer.from('\uFEFF')]),
		/Bundled license differs/,
	],
	[zipPath, Buffer.from('different'), /differs at the accepted revision/],
	[
		'release/OFL.txt',
		Buffer.concat([Buffer.from('Other credits\n'), license]),
		/Bundled license differs/,
	],
] as const)(
	'rejects an invalid release entry: %s',
	async (path, bytes, error) => {
		const { run, lock } = await setup();
		mockGitHubRelease(zipSync({ ...entries, [path]: bytes }));
		await expect(run()).rejects.toThrow(error);
		await expect(readFile(lock)).rejects.toMatchObject({ code: 'ENOENT' });
	},
);

it('ignores notice line endings and trailing spaces without changing the ZIP hash or accepted text', async () => {
	const { run } = await setup();
	const text = license.toString();
	const bundled = Buffer.from(text.replaceAll('\n', ' \t\r\n'));
	const sha256 = mockGitHubRelease(
		zipSync({ ...entries, 'release/OFL.txt': bundled }),
	);
	server.use(
		http.get(licenseUrl, () => new Response(text.replaceAll('\n', ' \n'))),
	);
	const result = await run();
	assert.isDefined(result.directory);
	expect(result.lock.fonts.recursive).toMatchObject({ sha256 });
	expect(
		await readFile(join(result.directory, 'sources/recursive/license.txt')),
	).toEqual(license);
});

it('checks the pinned repository notice separately from the ZIP filename on shared releases', async () => {
	const { root, family, metadata, run, adopt } = await setup();
	const path = 'fonts/alternate/LICENSE-OFL';
	const url = licenseUrl.replace('OFL.txt', path);
	const sibling = join(root, 'sources/sibling');
	await cp(family, sibling, { recursive: true });
	await writeFile(
		join(sibling, 'metadata.json'),
		JSON.stringify({
			...metadata,
			id: 'sibling',
			license: { ...metadata.license, url },
		}),
	);
	await writeFile(
		join(root, 'recipes/recursive.toml'),
		`repository="example/recursive"
[fonts.recursive]
license="OFL.txt"
files=["Example-Regular.ttf"]
[fonts.sibling]
license={release="OFL.txt",repository="fonts/alternate/LICENSE-OFL"}
files=["Example-Regular.ttf"]`,
	);
	server.use(http.get(url, () => new Response(license)));
	await adopt();
	const commit = 'c'.repeat(40);
	mockGitHubRelease(archive, {
		tag: 'next',
		commit,
		published: '2026-03-01T00:00:00Z',
	});
	const next = url.replace(revision, commit);
	server.use(http.get(next, () => new Response(license)));
	const update = await run({ update: true });
	assert.isDefined(update.directory);
	const data = JSON.parse(
		await readFile(
			join(update.directory, 'sources/sibling/metadata.json'),
			'utf8',
		),
	);
	expect(data).toHaveProperty('license.url', next);
	server.use(http.get(next, () => new Response('Different attribution')));
	const errors: string[] = [];
	await run({
		update: true,
		onFailure: (id, error) => errors.push(`${id}: ${error}`),
	});
	expect(errors).toEqual([
		expect.stringMatching(/^sibling: .*Bundled license differs/),
	]);
});

it.each([
	'../OFL.txt',
	'dir/../OFL.txt',
	'/OFL.txt',
	'OFL.txt?ref=main',
	'https://example.org/OFL.txt',
])('rejects non-relative repository notice %s', async (path) => {
	const { root, run } = await setup();
	await writeFile(
		join(root, 'recipes/recursive.toml'),
		`repository="example/recursive"
[fonts.recursive]
license="${path}"
files=["Example-Regular.ttf"]`,
	);
	await expect(run()).rejects.toThrow('repository-relative notice path');
});

it('accepts repeated copies of the same notice at the root and beside selected fonts', async () => {
	const { run } = await setup();
	const copy = Buffer.from(license.toString().replaceAll('\n', '  \r\n'));
	mockGitHubRelease(
		zipSync({
			...entries,
			'OFL.txt': license,
			LICENSE: license,
			'release/fonts/ttf/OFL.txt': copy,
		}),
	);
	const result = await run();
	expect(result.lock.fonts.recursive.originals).toEqual({
		[fontPath]: hash('sha256', font),
	});
	mockGitHubRelease(
		zipSync({
			...entries,
			'OFL.txt': license,
			'release/OFL.txt': Buffer.concat([
				Buffer.from('Independent credits\n'),
				license,
			]),
		}),
	);
	await expect(run()).rejects.toThrow(/Nested license/);
});

it('rejects changes inside a line of the pinned notice', async () => {
	const { run } = await setup();
	mockGitHubRelease(archive);
	server.use(
		http.get(
			licenseUrl,
			() =>
				new Response(license.toString().replace('Copyright ', 'Copyright  ')),
		),
	);
	await expect(run()).rejects.toThrow(/Bundled license differs/);
});

it('refuses to drop attribution from an accepted notice', async () => {
	const { run, lock, family } = await setup();
	mockGitHubRelease(archive);
	await writeFile(
		join(family, 'license.txt'),
		Buffer.concat([Buffer.from('Additional copyright\n'), license]),
	);
	await expect(run()).rejects.toThrow(/attribution changed/);
	await expect(readFile(lock)).rejects.toMatchObject({ code: 'ENOENT' });
});

it.each([
	[
		'release/OFL.txt',
		Buffer.concat([license, Buffer.from('More credits')]),
		license.length,
	],
	['release/NOTICE/', Buffer.from('Hidden authors'), 0],
] as const)(
	'rejects a false declared length for %s',
	async (name, data, length) => {
		const { run } = await setup();
		const truncated = Buffer.from(
			zipSync({
				[name]: data,
				...(name === 'release/OFL.txt' ? {} : { 'release/OFL.txt': license }),
				[zipPath]: font,
			}),
		);
		// The first central directory entry describes the targeted file.
		const directory = truncated.readUInt32LE(truncated.length - 6);
		truncated.writeUInt32LE(length, directory + 24);
		mockGitHubRelease(truncated);
		await expect(run()).rejects.toThrow(/Incorrect ZIP entry size/);
	},
);

it('discards the staged sources and lock if the family check fails', async () => {
	const { run, lock } = await setup();
	mockGitHubRelease(archive);
	let source = '';
	await expect(
		run({}, async (directory) => {
			source = directory;
			throw new Error('failed WOFF2 check');
		}),
	).rejects.toThrow(/failed WOFF2/);
	expect(source).not.toBe('');
	await expect(readdir(source)).rejects.toMatchObject({ code: 'ENOENT' });
	await expect(readFile(lock)).rejects.toMatchObject({ code: 'ENOENT' });
});
