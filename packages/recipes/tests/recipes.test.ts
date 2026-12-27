import { hash } from 'node:crypto';
import {
	copyFile,
	cp,
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	rm,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
	loadStaticFontFixture,
	loadVariableFontFixture,
} from '@fontsource-utils/font-fixtures';
import * as registryData from '@fontsource-utils/registry/data';
import { zipSync } from 'fflate';
import { parse } from 'smol-toml';
import { assert, expect, it, onTestFinished, vi } from 'vitest';

import {
	checkRelease,
	discoverUnchanged,
	ScanError,
	stageRelease,
} from '../index.ts';
import type { ReleaseOptions } from '../src/recipe.ts';

const revision = 'a'.repeat(40);
const licenseUrl = `https://raw.githubusercontent.com/example/recursive/${revision}/OFL.txt`;
const fixture = new URL(
	'../../../registry/data/families/google/abel/',
	import.meta.url,
);
const license = await readFile(new URL('license.txt', fixture));

async function registerCommunityFamily(
	registry: string,
	status: 'active' | 'deprecated',
) {
	const community = join(registry, 'families/fontsource/recursive');
	await mkdir(community);
	const record = JSON.parse(
		await readFile(new URL('family.json', fixture), 'utf8'),
	);
	await writeFile(
		join(community, 'family.json'),
		JSON.stringify({ ...record, status }),
	);
}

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
const routes = new Map<string, () => Response>();

async function readLock(path: string) {
	return parse(await readFile(path, 'utf8'));
}

async function setup() {
	vi.stubGlobal('fetch', async (url: string) => {
		const respond = routes.get(url);
		if (!respond) {
			throw new Error(`Unexpected URL: ${url}`);
		}
		return respond();
	});
	onTestFinished(() => {
		routes.clear();
		vi.unstubAllGlobals();
	});
	const root = await mkdtemp(join(tmpdir(), 'fontsource-recipe-'));
	onTestFinished(() => rm(root, { recursive: true, force: true }));
	const registry = join(root, 'registry');
	await mkdir(join(registry, 'families/google'), { recursive: true });
	await mkdir(join(registry, 'families/fontsource'), { recursive: true });
	await copyFile(
		new URL('../../../registry/data/upstreams.json', import.meta.url),
		join(registry, 'upstreams.json'),
	);
	const { readCommunityUpdates } = registryData;
	const lookup = vi
		.spyOn(registryData, 'readCommunityUpdates')
		.mockImplementation((ids) => readCommunityUpdates(ids, registry));
	onTestFinished(() => lookup.mockRestore());
	const family = join(root, 'sources/recursive');
	await mkdir(join(family, 'files'), { recursive: true });
	await mkdir(join(root, 'recipes'));
	await writeFile(
		join(root, 'recipes/recursive.toml'),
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
	await writeFile(join(family, 'metadata.json'), JSON.stringify(metadata));
	await writeFile(join(family, 'license.txt'), license);
	await writeFile(join(family, 'description.en-US.md'), 'Editorial text.');
	await writeFile(join(family, fontPath), font);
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
		release(archive);
		const initial = await run();
		assert.isDefined(initial.directory);
		await copyFile(join(initial.directory, 'recipes/recursive.lock'), lock);
		return initial.lock;
	}
	return { root, family, metadata, lock, run, adopt, registry };
}

function release(
	archive: Uint8Array<ArrayBuffer>,
	{
		tag = 'v1.0',
		names = ['recursive-1.0.zip'],
		commit = revision,
		published = '2026-01-01T00:00:00Z',
		pinned = false,
		repository = 'example/recursive',
	} = {},
) {
	const sha256 = hash('sha256', archive);
	const api = 'https://api.github.com/repos/example/recursive';
	const metadata = () =>
		Response.json({
			url: `https://api.github.com/repos/${repository}/releases/1`,
			tag_name: tag,
			published_at: published,
			assets: names.map((name) => ({
				name,
				size: archive.length,
				digest: `sha256:${sha256}`,
			})),
		});
	if (!pinned) {
		routes.set(`${api}/releases/latest`, metadata);
	}
	routes.set(`${api}/releases/tags/${tag}`, metadata);
	routes.set(`${api}/commits/refs%2Ftags%2F${tag}`, () => new Response(commit));
	routes.set(licenseUrl.replace(revision, commit), () => new Response(license));
	routes.set(
		`https://github.com/example/recursive/releases/download/${tag}/${names[0]}`,
		() => new Response(archive),
	);
	return sha256;
}

it('pins the selected originals and replays the release without changing the checkout', async () => {
	const { lock, run, family } = await setup();
	const sha256 = release(archive, { pinned: true });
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

	release(archive, { pinned: true, commit: 'b'.repeat(40) });
	await expect(run()).rejects.toThrow(/changed/);
	release(zipSync({ ...entries, README: license }), { pinned: true });
	await expect(run()).rejects.toThrow(/changed/);
	expect(await readLock(lock)).toEqual(initial.lock);
});

it('rejects moved or older releases and skips unchanged inputs', async () => {
	const { run, lock, adopt } = await setup();
	await expect(run({ update: true })).rejects.toThrow(/accepted lock/);
	const accepted = await adopt();
	const unchanged = { unchanged: true, lock: accepted };
	await expect(run({ update: true })).resolves.toEqual(unchanged);
	release(archive, { tag: 'v1.0-reissued', published: '2026-02-01T00:00:00Z' });
	await expect(run({ update: true })).resolves.toEqual(unchanged);
	// Even a newer release with identical contents must not hide a moved pin.
	release(archive, { pinned: true, commit: 'b'.repeat(40) });
	await expect(run({ update: true })).rejects.toThrow(/v1\.0 changed/);
	release(zipSync({ ...entries, README: license }));
	await expect(run({ update: true })).rejects.toThrow(/changed/);
	release(archive, { tag: 'old', published: '2025-01-01T00:00:00Z' });
	await expect(run({ update: true })).rejects.toThrow(/older/);
	expect(await readLock(lock)).toEqual(accepted);
});

it('stages only the new original and provenance, preserving curated metadata and the accepted lock', async () => {
	const { run, lock, metadata, family, adopt } = await setup();
	const accepted = await adopt();
	const commit = 'c'.repeat(40);
	const updated = Buffer.concat([font, Buffer.alloc(4)]);
	release(zipSync({ ...entries, [zipPath]: updated }), {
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
	release(
		zipSync({ ...entries, [zipPath]: Buffer.concat([font, Buffer.alloc(4)]) }),
		{
			tag: 'next',
			commit,
			published: '2026-02-01T00:00:00Z',
		},
	);
	const fetchRelease = globalThis.fetch;
	vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
		const auth = new Headers(init.headers).get('authorization');
		expect(auth).toBe(
			new URL(url).hostname === 'api.github.com'
				? 'Bearer read-only-test'
				: null,
		);
		return fetchRelease(url, init);
	});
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
		vi.stubGlobal(
			'fetch',
			async () =>
				new Response(null, { status, headers: { 'retry-after': '60' } }),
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
	routes.clear();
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
	release(archive, { tag: 'next', commit, published: '2026-02-01T00:00:00Z' });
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
	release(archive, { pinned: true, commit: 'c'.repeat(40) });
	await expect(accept([])).rejects.toThrow(/v1.0 changed/);
	release(archive, { pinned: true });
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
		vi.stubGlobal('fetch', async () =>
			Response.json({
				data: { r0: { nameWithOwner: lock.repository, latestRelease } },
			}),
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

it('rejects denied API access even with partial discovery data', async () => {
	const { root, adopt } = await setup();
	await adopt();
	vi.stubGlobal('fetch', async () => new Response(null, { status: 403 }));
	await expect(
		checkRelease(root, 'recursive', () => {}, 'token'),
	).rejects.toBeInstanceOf(ScanError);
	vi.stubGlobal('fetch', async () =>
		Response.json({
			data: { r0: null },
			errors: [{ type: 'FORBIDDEN', message: 'denied' }],
		}),
	);
	await expect(
		discoverUnchanged(root, ['recursive'], 'token'),
	).rejects.toBeInstanceOf(ScanError);
});

it('stops discovery on an expired installation token or a GraphQL quota error', async () => {
	const { root, adopt } = await setup();
	await adopt();
	vi.stubGlobal('fetch', async () => new Response(null, { status: 401 }));
	await expect(
		discoverUnchanged(root, ['recursive'], 'expired'),
	).rejects.toBeInstanceOf(ScanError);
	vi.stubGlobal('fetch', async () =>
		Response.json({
			data: { r0: null },
			errors: [{ type: 'RATE_LIMITED', message: 'limit' }],
		}),
	);
	await expect(
		discoverUnchanged(root, ['recursive'], 'read'),
	).rejects.toBeInstanceOf(ScanError);
});

it('retries a connection timeout once, but surfaces a persistent outage', async () => {
	const { root, adopt } = await setup();
	await adopt();
	const timeout = new TypeError('fetch failed', {
		cause: { code: 'UND_ERR_CONNECT_TIMEOUT' },
	});
	const request = vi.fn(fetch).mockRejectedValueOnce(timeout);
	vi.stubGlobal('fetch', request);
	await expect(
		checkRelease(root, 'recursive', () => {}),
	).resolves.toBeUndefined();
	request.mockClear().mockRejectedValue(timeout);
	await expect(checkRelease(root, 'recursive', () => {})).rejects.toBe(timeout);
	expect(request).toHaveBeenCalledTimes(2);
});

it('reports broken latest assets even when the pinned release still replays', async () => {
	const { root, lock, adopt } = await setup();
	const accepted = await adopt();
	release(archive, { names: ['one.zip', 'two.zip'] });
	release(archive, { pinned: true });
	await expect(checkRelease(root, 'recursive', () => {})).rejects.toThrow(
		/expected one ZIP/,
	);
	expect(await readLock(lock)).toEqual(accepted);
});

it('rejects repository transfers and ambiguous assets', async () => {
	const { run } = await setup();
	release(archive, { repository: 'other/recursive' });
	await expect(run()).rejects.toThrow(/Release repository differs/);
	release(archive, { names: ['first.zip', 'second.zip'] });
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
		release(zipSync({ ...entries, [path]: bytes }));
		await expect(run()).rejects.toThrow(error);
		await expect(readFile(lock)).rejects.toMatchObject({ code: 'ENOENT' });
	},
);

it('ignores notice line endings and trailing spaces without changing the ZIP hash or accepted text', async () => {
	const { run } = await setup();
	const text = license.toString();
	const bundled = Buffer.from(text.replaceAll('\n', ' \t\r\n'));
	const sha256 = release(zipSync({ ...entries, 'release/OFL.txt': bundled }));
	routes.set(licenseUrl, () => new Response(text.replaceAll('\n', ' \n')));
	const result = await run();
	assert.isDefined(result.directory);
	expect(result.lock.sha256).toBe(sha256);
	expect(
		await readFile(join(result.directory, 'sources/recursive/license.txt')),
	).toEqual(license);
});

it('rejects changes inside a line of the pinned notice', async () => {
	const { run } = await setup();
	release(archive);
	routes.set(
		licenseUrl,
		() => new Response(license.toString().replace('Copyright ', 'Copyright  ')),
	);
	await expect(run()).rejects.toThrow(/Bundled license differs/);
});

it('refuses to drop attribution from an accepted notice', async () => {
	const { run, lock, family } = await setup();
	release(archive);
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
	release(truncated);
	await expect(run()).rejects.toThrow(/Incorrect ZIP entry size/);
});

it('discards the staged sources and lock if the family check fails', async () => {
	const { run, lock } = await setup();
	release(archive);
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
