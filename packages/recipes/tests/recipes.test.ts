import { hash } from 'node:crypto';
import {
	copyFile,
	cp,
	mkdir,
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
	discoverUnchanged,
	ScanError,
	stageRelease,
} from '../index.ts';
import type { ReleaseOptions } from '../src/recipe.ts';
import { license, licenseUrl, mockGitHubRelease, revision } from './github.ts';
import { mockRecipeRegistry, registerCommunityFamily } from './registry.ts';

const font = loadStaticFontFixture();
const filename = 'Example-Regular.ttf';
const fontPath = `files/${filename}`;
const zipPath = `release/fonts/ttf/${filename}`;
const entries = {
	'release/OFL.txt': license,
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
	const registry = await mockRecipeRegistry(root);
	const family = join(root, 'sources/recursive');
	await writeFixture(
		root,
		'recipes/recursive.toml',
		'repository = "example/recursive"\nfamilies = ["recursive"]\n',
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
		options: ReleaseOptions = {},
		check: (directory: string) => void | Promise<void> = () => {},
	) {
		const result = await stageRelease(root, 'recursive', options, check);
		const out = result.directory;
		if (out) {
			onTestFinished(() => rm(out, { recursive: true, force: true }));
		}
		return result;
	}
	async function adopt() {
		mockGitHubRelease(archive);
		const initial = await run();
		assert.isDefined(initial.directory);
		await copyFile(join(initial.directory, 'recipes/recursive.lock'), lock);
		return initial.lock;
	}
	return { root, family, metadata, lock, run, adopt, registry };
}

it('pins the selected originals and replays the release without changing the checkout', async () => {
	const { lock, run, family } = await setup();
	const sha256 = mockGitHubRelease(archive, { pinned: true });
	const initial = await run({ tag: 'v1.0' });
	expect(initial.lock).toMatchObject({
		revision,
		tag: 'v1.0',
		sha256,
		asset: 'recursive-1.0.zip',
		originals: { recursive: { [fontPath]: hash('sha256', font) } },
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
	expect(result.families).toEqual([{ id: 'recursive', changed: [fontPath] }]);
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
		tag: '2026-r2',
		revision: commit,
		originals: { recursive: { [fontPath]: hash('sha256', updated) } },
	});
	expect(await readLock(lock)).toEqual(accepted);
	expect(await readFile(original)).toEqual(Buffer.from(font));
});

it('checks the pin and a new release without retaining either candidate or changing the lock', async () => {
	const { root, lock, adopt } = await setup();
	const checked = new Map<string, string>();
	const proposals: string[] = [];
	const check = () =>
		checkRelease(
			root,
			'recursive',
			async (directory) => {
				const data = JSON.parse(
					await readFile(join(directory, 'metadata.json'), 'utf8'),
				);
				checked.set(data.project.revision, directory);
			},
			'read-only-test',
			async (directory, previous, proposed) => {
				expect(previous.tag).toBe('v1.0');
				proposals.push(proposed.tag);
				expect(
					await readLock(join(directory, 'recipes/recursive.lock')),
				).toEqual(proposed);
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

it('skips Google and deprecated families without contacting GitHub or reading removed sources', async () => {
	const { root, family, registry, adopt, run } = await setup();
	const lock = await adopt();
	await rm(family, { recursive: true });
	server.resetHandlers();
	const google = join(registry, 'families/google/recursive');
	await mkdir(google);
	const check = () => checkRelease(root, 'recursive', () => {});
	await expect(check()).resolves.toBeUndefined();
	expect(await discoverUnchanged(root, ['recursive'], 'token')).toEqual(
		new Set(),
	);
	await rm(google, { recursive: true });
	const upstreamsPath = join(registry, 'upstreams.json');
	const upstreams = JSON.parse(await readFile(upstreamsPath, 'utf8'));
	await writeFile(
		upstreamsPath,
		JSON.stringify({
			...upstreams,
			googleFonts: { ...upstreams.googleFonts, heldMigrations: ['recursive'] },
		}),
	);
	await expect(check()).resolves.toBeUndefined();
	await writeFile(upstreamsPath, JSON.stringify(upstreams));
	await registerCommunityFamily(registry, 'deprecated');
	await expect(check()).resolves.toBeUndefined();
	expect(await run({ update: true })).toEqual({ lock, unchanged: true });
});

it('advances an active sibling alone and replays the older pin when Google withdraws', async () => {
	const { root, family, metadata, registry, adopt, lock } = await setup();
	const sibling = join(root, 'sources/sibling');
	await cp(family, sibling, { recursive: true });
	await writeFile(
		join(sibling, 'metadata.json'),
		JSON.stringify({ ...metadata, id: 'sibling' }),
	);
	await writeFile(
		join(root, 'recipes/recursive.toml'),
		'repository = "example/recursive"\nfamilies = ["recursive","sibling"]\n',
	);
	const original = await adopt();
	const google = join(registry, 'families/google/recursive');
	await mkdir(google);
	const commit = 'b'.repeat(40);
	mockGitHubRelease(archive, {
		tag: 'next',
		commit,
		published: '2026-02-01T00:00:00Z',
	});
	async function accept(expected: string[]) {
		return checkRelease(
			root,
			'recursive',
			() => {},
			undefined,
			async (directory, _, proposed) => {
				expect(Object.keys(proposed.originals)).toEqual(expected);
				expect((await readdir(join(directory, 'sources'))).sort()).toEqual(
					expected,
				);
				await cp(join(directory, 'sources'), join(root, 'sources'), {
					recursive: true,
				});
				await copyFile(join(directory, 'recipes/recursive.lock'), lock);
			},
		);
	}
	expect(await accept(['sibling'])).toBe('next');
	expect(await readLock(lock)).toMatchObject({
		retained: [
			{ ...original, originals: { recursive: original.originals.recursive } },
		],
	});
	expect(
		JSON.parse(await readFile(join(family, 'metadata.json'), 'utf8')).project
			.revision,
	).toBe(revision);
	await rm(google, { recursive: true });
	await expect(accept([])).resolves.toBeUndefined();
	await registerCommunityFamily(registry, 'active');
	const acceptedLock = await readFile(lock, 'utf8');
	await writeFile(
		lock,
		acceptedLock.replace(original.published, '2027-01-01T00:00:00Z'),
	);
	await expect(accept([])).rejects.toThrow(/Retained release/);
	await writeFile(lock, acceptedLock);
	expect(await discoverUnchanged(root, ['recursive'], 'token')).toEqual(
		new Set(),
	);
	mockGitHubRelease(archive, { pinned: true, commit: 'c'.repeat(40) });
	await expect(accept([])).rejects.toThrow(/v1.0 changed/);
	mockGitHubRelease(archive, { pinned: true });
	expect(await accept(['recursive', 'sibling'])).toBe('next');
	expect(await readLock(lock)).not.toHaveProperty('retained');
	expect(
		JSON.parse(await readFile(join(family, 'metadata.json'), 'utf8')).project
			.revision,
	).toBe(commit);
	await expect(
		checkRelease(root, 'recursive', () => {}),
	).resolves.toBeUndefined();
});

it('only skips complete matching GitHub releases during discovery', async () => {
	const { root, adopt } = await setup();
	const lock = await adopt();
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
					data: { r0: { nameWithOwner: lock.repository, latestRelease } },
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
		checkRelease(root, 'recursive', () => {}, 'token'),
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
	['../outside.ttf', font, /Unsafe/],
	['release/./NOTICE', license, /Unsafe/],
	[`release/more/${filename}`, font, /Ambiguous filename/],
	['release/fonts/ttf/OFL.txt', Buffer.from('Other credits'), /Nested license/],
	['release/NOTICE', Buffer.from('Extra credits'), /Additional license notice/],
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
	expect(result.lock.sha256).toBe(sha256);
	expect(
		await readFile(join(result.directory, 'sources/recursive/license.txt')),
	).toEqual(license);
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

it('rejects an entry that would truncate a bundled notice to the accepted text', async () => {
	const { run } = await setup();
	const truncated = Buffer.from(
		zipSync({
			...entries,
			'release/OFL.txt': Buffer.concat([license, Buffer.from('More credits')]),
		}),
	);
	// The first central directory entry describes the license.
	const directory = truncated.readUInt32LE(truncated.length - 6);
	truncated.writeUInt32LE(license.length, directory + 24);
	mockGitHubRelease(truncated);
	await expect(run()).rejects.toThrow(/Incorrect ZIP entry size/);
});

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
