import { createHash } from 'node:crypto';
import {
	copyFile,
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
import { zipSync } from 'fflate';
import { parse } from 'smol-toml';
import { assert, expect, it, onTestFinished, vi } from 'vitest';

import { stageRelease } from '../index.ts';

const revision = 'a'.repeat(40);
const licenseUrl = `https://raw.githubusercontent.com/example/recursive/${revision}/OFL.txt`;
const license = await readFile(
	new URL(
		'../../../registry/data/families/google/abel/license.txt',
		import.meta.url,
	),
);

const font = loadStaticFontFixture();
const filename = 'Example-Regular.ttf';
const entries = {
	'release/OFL.txt': license,
	[`release/fonts/ttf/${filename}`]: font,
	'release/fonts/variable/Example[wght].ttf': loadVariableFontFixture(),
	'release/fonts/variable/OFL.txt': Buffer.from('Unselected edition'),
};

const routes = new Map<string, () => Response>();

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
			{ path: `files/${filename}`, variant: { weight: 400, style: 'normal' } },
		],
	};
	await writeFile(join(family, 'metadata.json'), JSON.stringify(metadata));
	await writeFile(join(family, 'license.txt'), license);
	await writeFile(join(family, 'description.en-US.md'), 'Editorial text.');
	await writeFile(join(family, 'files', filename), font);
	const lock = join(root, 'recipes/recursive.lock');
	async function run(
		options: { tag?: string; update?: boolean } = {},
		check: (directory: string) => void | Promise<void> = () => {},
	) {
		const result = await stageRelease(root, 'recursive', options, check);
		const out = result.directory;
		if (out) {
			onTestFinished(() => rm(out, { recursive: true, force: true }));
		}
		return result;
	}
	return { family, metadata, lock, run };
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
	const sha256 = createHash('sha256').update(archive).digest('hex');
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
	const archive = zipSync(entries);
	const sha256 = release(archive, { pinned: true });
	const initial = await run({ tag: 'v1.0' });
	expect(initial.lock).toMatchObject({
		revision,
		tag: 'v1.0',
		sha256,
		asset: 'recursive-1.0.zip',
		originals: {
			recursive: {
				[`files/${filename}`]: createHash('sha256').update(font).digest('hex'),
			},
		},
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
		`files/${filename}`,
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
	expect(parse(await readFile(lock, 'utf8'))).toEqual(initial.lock);
});

it('rejects moved or older releases and skips unchanged inputs', async () => {
	const { run, lock } = await setup();
	await expect(run({ update: true })).rejects.toThrow(/accepted lock/);
	const archive = zipSync(entries);
	release(archive);
	const initial = await run();
	assert.isDefined(initial.directory);
	await copyFile(join(initial.directory, 'recipes/recursive.lock'), lock);
	expect(await run({ update: true })).toEqual({
		unchanged: true,
		lock: initial.lock,
	});
	release(archive, { tag: 'v1.0-reissued', published: '2026-02-01T00:00:00Z' });
	expect(await run({ update: true })).toEqual({
		unchanged: true,
		lock: initial.lock,
	});
	// Even a newer release with identical contents must not hide a moved pin.
	release(archive, { pinned: true, commit: 'b'.repeat(40) });
	await expect(run({ update: true })).rejects.toThrow(/v1\.0 changed/);
	release(zipSync({ ...entries, README: license }));
	await expect(run({ update: true })).rejects.toThrow(/changed/);
	release(archive, { tag: 'old', published: '2025-01-01T00:00:00Z' });
	await expect(run({ update: true })).rejects.toThrow(/older/);
	expect(parse(await readFile(lock, 'utf8'))).toEqual(initial.lock);
});

it('stages only the new original and provenance, preserving curated metadata and the accepted lock', async () => {
	const { run, lock, metadata, family } = await setup();
	release(zipSync(entries));
	const initial = await run();
	assert.isDefined(initial.directory);
	await copyFile(join(initial.directory, 'recipes/recursive.lock'), lock);
	const commit = 'c'.repeat(40);
	const updated = Buffer.concat([font, Buffer.alloc(4)]);
	release(zipSync({ ...entries, [`release/fonts/ttf/${filename}`]: updated }), {
		tag: '2026-r2',
		commit,
		published: '2026-03-01T00:00:00Z',
	});
	const original = join(family, 'files', filename);
	await writeFile(original, updated);
	await expect(run({ update: true })).rejects.toThrow(
		/Accepted originals differ/,
	);
	await writeFile(original, font);
	const result = await run({ update: true });
	assert.isDefined(result.directory);
	expect(result.families).toEqual([
		{ id: 'recursive', changed: [`files/${filename}`] },
	]);
	const candidate = join(result.directory, 'sources/recursive');
	expect(await readdir(join(candidate, 'files'))).toEqual([filename]);
	expect(await readFile(join(candidate, 'files', filename))).toEqual(updated);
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
	expect(
		parse(
			await readFile(join(result.directory, 'recipes/recursive.lock'), 'utf8'),
		),
	).toMatchObject({
		tag: '2026-r2',
		revision: commit,
		originals: {
			recursive: {
				[`files/${filename}`]: createHash('sha256')
					.update(updated)
					.digest('hex'),
			},
		},
	});
	expect(parse(await readFile(lock, 'utf8'))).toEqual(initial.lock);
	expect(await readFile(join(family, 'files', filename))).toEqual(
		Buffer.from(font),
	);
});

it('refuses to adopt ambiguous, unsafe or different sources and incomplete notices', async () => {
	const { run, lock, family } = await setup();
	release(zipSync(entries), { repository: 'other/recursive' });
	await expect(run()).rejects.toThrow(/Release repository differs/);
	release(zipSync(entries), { names: ['first.zip', 'second.zip'] });
	await expect(run()).rejects.toThrow(/one ZIP/);
	release(zipSync({ ...entries, '../outside.ttf': font }));
	await expect(run()).rejects.toThrow(/Unsafe/);
	release(zipSync({ ...entries, [`release/more/${filename}`]: font }));
	await expect(run()).rejects.toThrow(/Ambiguous filename/);
	release(
		zipSync({
			...entries,
			'release/fonts/ttf/OFL.txt': Buffer.from('Other credits'),
		}),
	);
	await expect(run()).rejects.toThrow(/Nested license/);
	for (const path of ['release/NOTICE', 'COPYRIGHT']) {
		release(zipSync({ ...entries, [path]: Buffer.from('Additional credits') }));
		await expect(run()).rejects.toThrow(/Additional license notice/);
	}
	release(zipSync({ ...entries, 'release/./NOTICE': license }));
	await expect(run()).rejects.toThrow(/Unsafe/);
	release(
		zipSync({
			...entries,
			[`release/fonts/ttf/${filename}`]: Buffer.from('different'),
		}),
	);
	await expect(run()).rejects.toThrow(/differs at the accepted revision/);
	release(
		zipSync({
			...entries,
			'release/OFL.txt': Buffer.concat([
				Buffer.from('Other credits\n'),
				license,
			]),
		}),
	);
	await expect(run()).rejects.toThrow(/Bundled license differs/);
	release(zipSync(entries));
	await writeFile(
		join(family, 'license.txt'),
		Buffer.concat([Buffer.from('Additional copyright\n'), license]),
	);
	await expect(run()).rejects.toThrow(/attribution changed/);
	await expect(readFile(lock)).rejects.toMatchObject({ code: 'ENOENT' });
});

it('rejects an entry that would truncate a bundled notice to the accepted text', async () => {
	const { run } = await setup();
	const archive = Buffer.from(
		zipSync({
			...entries,
			'release/OFL.txt': Buffer.concat([license, Buffer.from('More credits')]),
		}),
	);
	// The first central directory entry describes the license.
	const directory = archive.readUInt32LE(archive.length - 6);
	archive.writeUInt32LE(license.length, directory + 24);
	release(archive);
	await expect(run()).rejects.toThrow(/Incorrect ZIP entry size/);
});

it('discards the staged sources and lock if the family check fails', async () => {
	const { run, lock } = await setup();
	release(zipSync(entries));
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
