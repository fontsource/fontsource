import { readFileSync } from 'node:fs';
import {
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	rm,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { renderStyles, writePackage } from '@fontsource-utils/packager';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
	packageManifest as fixtureManifest,
	packageMetadata,
} from '../../../api/tests/fixtures/publication.ts';
import { mockPreparedRegistry } from '../../registry/src/fixtures/prepared.ts';
import { recursiveFixture } from '../../registry/src/fixtures/recursive.ts';
import { readJson, sha256, writeJson } from '../../registry/src/shared.ts';
import { publish } from '../src/cli.ts';
import { prepareRelease, type ReleaseOptions } from '../src/release.ts';
import { tarball, verifyRelease } from '../src/tarball.ts';

// Only npm pack runs for real, always offline. Never give a test access to npm publish.
const upload = vi.hoisted(() => vi.fn());
vi.mock(import('node:child_process'), async (original) => ({
	...(await original()),
	spawnSync: upload,
}));

let root: string;
let repository: string;
let out: string;
let packages: string;
const npm = new Map<string, unknown>();
function registry(input: string | URL) {
	const url = new URL(input);
	if (url.hostname !== 'registry.npmjs.org') {
		throw new Error(`Unexpected URL ${url}`);
	}
	const value = npm.get(url.pathname);
	return Promise.resolve(
		value ? Response.json(value) : new Response(null, { status: 404 }),
	);
}

function writeAbel(kind: 'static' | 'variable', artifact?: string) {
	const variable = kind === 'variable';
	const manifest = structuredClone(fixtureManifest);
	const filename = 'abel-full-400-normal.woff2';
	const content = Buffer.from('web font bytes');
	manifest.faces[0].sources[0].filename = filename;
	manifest.faces[0].isVariable = variable;
	return writePackage(
		join(packages, kind, 'abel'),
		{ ...packageMetadata, id: 'abel', provider: 'google' },
		{
			...manifest,
			css: renderStyles(manifest),
			fonts: [
				{
					filename: `files/${filename}`,
					format: 'woff2',
					content,
				},
			],
		},
		variable,
		artifact
			? {
					artifact,
					files: [
						{
							path: `files/${filename}`,
							size: content.length,
							sha256: sha256(content),
							url: `/v1/registry/families/abel/artifacts/${kind}/${artifact}/files/${filename}`,
						},
					],
				}
			: undefined,
	);
}

function local(options: Partial<ReleaseOptions> = {}) {
	return prepareRelease(['abel'], {
		fontFiles: repository,
		channel: 'stable',
		packages,
		out,
		...options,
	});
}

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'release-proof-'));
	repository = join(root, 'font-files');
	out = join(root, 'release');
	packages = join(root, 'review');
	await writeJson(join(repository, 'font-publish.json'), {
		providerLayout: true,
		packages: ['fonts/google', 'fonts/variable'],
	});
	await mkdir(join(repository, 'fonts/variable'), { recursive: true });
	await writeJson(join(repository, 'fonts/google/abel/package.json'), {
		name: '@fontsource/abel',
		version: '5.2.0',
		publishHash: 'old',
	});
	npm.clear();
	upload.mockReset();
	vi.stubGlobal('fetch', vi.fn(registry));
});

afterEach(async () => {
	vi.unstubAllGlobals();
	await rm(root, { recursive: true, force: true });
});

it('requires a stable, complete index and matching stamps for each v6 scope before contacting the registry', async () => {
	const run = () =>
		publish(['--dry-run', '--font-files', repository, '--out', out]);
	const index = join(repository, 'metadata/published.json');
	await expect(run()).rejects.toThrow('published.json');
	for (const invalid of [
		{},
		{ abel: { static: '6.0.0-rc.1' } },
		{ abel: { static: '0.0.0-stage' } },
		{ abel: { static: '5.2.0', varible: '6.0.0' } },
	]) {
		await writeJson(index, invalid);
		await expect(run()).rejects.toThrow();
	}
	await writeFile(index, '{');
	await expect(run()).rejects.toThrow(SyntaxError);
	await writeJson(index, { abel: { static: '6.0.0' } });
	await rm(join(repository, 'fonts/google/abel'), { recursive: true });
	const path = join(repository, 'fonts/google/static/abel/package.json');
	const pkg = { name: '@fontsource/abel', version: '6.0.0' };
	for (const descriptor of [
		pkg,
		{ ...pkg, publishHash: 'bad' },
		{ ...pkg, version: '6.0.1', publishHash: 'a'.repeat(64) },
	]) {
		await writeJson(path, descriptor);
		await expect(run()).rejects.toThrow(
			'Unconfirmed descriptor: @fontsource/abel',
		);
	}
	await writeJson(path, { ...pkg, publishHash: 'a'.repeat(64) });
	await writeJson(index, { abel: { static: '6.0.0', variable: '6.0.0' } });
	await expect(run()).rejects.toThrow(
		'Unconfirmed descriptor: @fontsource-variable/abel',
	);
	expect(fetch).not.toHaveBeenCalled();
});

it('checks local builds offline without authorizing uploads or mutating the baseline', async () => {
	await writeAbel('static');
	await publish([
		'--dry-run',
		'--font-files',
		repository,
		'--packages',
		packages,
		'--offline',
		'--out',
		out,
	]);
	const { selection, releaseDigest, changed } = await verifyRelease(out);
	expect(selection).toBeUndefined();
	expect(changed).toMatchObject([
		{
			name: '@fontsource/abel',
			version: '6.0.0',
			destination: 'fonts/google/static/abel',
		},
	]);
	await expect(
		publish([
			'--from',
			out,
			'--channel',
			'stable',
			'--allow-stable',
			'--approve-release',
			releaseDigest,
			'--approve-selection',
			'a'.repeat(64),
		]),
	).rejects.toThrow('selection');
	expect(
		await readJson(join(repository, 'fonts/google/abel/package.json')),
	).toMatchObject({ version: '5.2.0' });
	expect(await readdir(out)).toEqual(['manifest.json', 'tarballs', 'views']);
	expect(fetch).not.toHaveBeenCalled();
	expect(upload).not.toHaveBeenCalled();
});

it('rejects missing or altered release views even with an intact tarball', async () => {
	await writeAbel('static');
	await local({ offline: true });
	const path = join(out, 'views/static/abel.json');
	const view = JSON.parse(await readFile(path, 'utf8'));
	view.manifest.sourceModified = '1999-12-31';
	await writeFile(path, JSON.stringify(view));
	await expect(verifyRelease(out)).rejects.toThrow('Package view mismatch');
	await rm(path);
	await expect(verifyRelease(out)).rejects.toMatchObject({ code: 'ENOENT' });
});

it('does not repair corrupt or missing local fonts during offline packing', async () => {
	await writeAbel('static', 'b'.repeat(64));
	const font = join(packages, 'static/abel/files/abel-full-400-normal.woff2');
	const run = () => local({ offline: true, cache: join(root, 'empty') });
	await writeFile(font, 'bad font bytes');
	await expect(run()).rejects.toThrow('artifact integrity mismatch');
	await rm(font);
	await expect(run()).rejects.toThrow('Missing offline object');
	await expect(readFile(font)).rejects.toMatchObject({ code: 'ENOENT' });
	await expect(readdir(out)).rejects.toMatchObject({ code: 'ENOENT' });
	expect(fetch).not.toHaveBeenCalled();
});

it('rejects a checksum-valid stylesheet pointing to an absent font before packing', async () => {
	await writeAbel('static');
	const pkg = join(packages, 'static/abel');
	const path = join(packages, 'inventory/static/abel.json');
	const wrong = '@font-face{src:url("./files/missing.woff2")}';
	await writeFile(join(pkg, 'index.css'), wrong);
	const inventory = JSON.parse(await readFile(path, 'utf8'));
	await writeJson(path, {
		...inventory,
		css: {
			'index.css': sha256(wrong),
			'400.css': sha256(await readFile(join(pkg, '400.css'))),
		},
	});
	await expect(local({ offline: true })).rejects.toThrow(
		'@fontsource/abel: incorrect font references in index.css',
	);
	await writeFile(join(pkg, 'index.css'), 'edited');
	await expect(local({ offline: true })).rejects.toThrow(
		'index.css: artifact integrity mismatch',
	);
	await expect(readdir(out)).rejects.toMatchObject({ code: 'ENOENT' });
});

it('skips only exact exclusions or confirmed hashes and never fetches unchanged fonts', async () => {
	await writeAbel('static');
	await writeAbel('variable');
	const config = join(repository, 'font-publish.json');
	const roots = ['fonts/google', 'fonts/variable'];
	await writeJson(config, {
		providerLayout: true,
		packages: roots,
		exclude: ['@fontsource-variable/abel'],
	});
	const first = await local({ offline: true });
	expect(first).toMatchObject([{ name: '@fontsource/abel', version: '6.0.0' }]);
	await writeJson(join(repository, 'metadata/published.json'), {
		abel: { static: '6.2.3', variable: '6.0.4' },
	});
	await rm(join(repository, 'fonts/google/abel'), { recursive: true });
	await writeJson(join(repository, 'fonts/google/static/abel/package.json'), {
		name: first[0].name,
		version: '6.2.3',
		publishHash: first[0].hash,
	});
	await rm(join(packages, 'static/abel/files'), { recursive: true });
	expect(await local({ out: join(root, 'unchanged'), offline: true })).toEqual(
		[],
	);
	await writeJson(config, { providerLayout: true, packages: roots });
	expect(
		await local({ out: join(root, 'mixed'), offline: true }),
	).toMatchObject([{ name: '@fontsource-variable/abel', version: '6.0.5' }]);
	const stamped = join(root, 'text');
	await publish(['--dry-run', '--from', out, '--offline', '--out', stamped]);
	await writeFile(join(stamped, 'static/abel/LICENSE'), 'tampered');
	await expect(
		local({ packages: stamped, out: join(root, 'stale'), offline: true }),
	).rejects.toThrow('stale publishHash');
	expect(fetch).not.toHaveBeenCalled();
});

it.each([
	['5.2.0', '6.0.0', '6.0.1'],
	['6.0.0', '6.0.1', '6.0.2'],
	['5.2.0', '6.0.0-rc.0', '6.0.0-rc.1'],
])(
	'skips different occupied bytes at %s -> %s',
	async (baseline, occupied, expected) => {
		await writeAbel('static');
		await writeJson(join(repository, 'metadata/published.json'), {
			abel: { static: baseline },
		});
		npm.set(`/@fontsource/abel/${occupied}`, {
			name: '@fontsource/abel',
			version: occupied,
			publishHash: 'different',
		});
		const [result] = await local({
			channel: occupied.includes('-rc.') ? 'rc' : 'stable',
		});
		expect(result.version).toBe(expected);
	},
);

it('reuses a matching occupied version only when its actual archive matches', async () => {
	await writeAbel('static');
	const [first] = await local();
	const path = '/@fontsource/abel/6.0.0';
	const published = {
		name: first.name,
		version: first.version,
		publishHash: first.hash,
	};
	npm.set(path, { ...published, dist: { integrity: first.integrity } });
	expect(await local({ out: join(root, 'retry') })).toEqual([first]);
	npm.set(path, { ...published, dist: { integrity: 'sha512-different' } });
	await expect(local({ out: join(root, 'conflict') })).rejects.toThrow(
		'different archive integrity',
	);
	npm.set(path, published);
	await expect(local({ out: join(root, 'missing') })).rejects.toThrow(
		'Missing archive integrity',
	);
});

async function dryRun(channel: 'rc' | 'stable') {
	await writeJson(join(repository, 'metadata/published.json'), {
		abel: { static: '5.2.0' },
	});
	const { source, snapshot } = recursiveFixture();
	snapshot.families[0].provider = 'google';
	const prepared = await mockPreparedRegistry(root, source, snapshot);
	await publish([
		'--dry-run',
		'--font-files',
		repository,
		'--out',
		out,
		'--cache',
		join(root, 'cache'),
		'--channel',
		channel,
		...(channel === 'stable' ? ['--expect-revision', snapshot.revision] : []),
	]);
	expect(upload).not.toHaveBeenCalled();
	expect(await readdir(out)).toEqual(['manifest.json', 'tarballs', 'views']);
	const release = await verifyRelease(out);
	expect(release.changed).toHaveLength(2);
	expect(release.changed[0].artifact).toEqual(prepared[0].artifact);
	const args = [
		'--from',
		out,
		'--channel',
		channel,
		'--approve-selection',
		release.selection ?? '',
		'--approve-release',
		release.releaseDigest,
	];
	return { args, prepared, ...release };
}

it('rejects changed selection, channel, stale processor and corrupt last archive before writing anything', {
	timeout: 20000,
}, async () => {
	const { args, prepared, changed } = await dryRun('rc');
	const stale = join(root, 'stale');
	await expect(
		publish([
			'--dry-run',
			'--font-files',
			repository,
			'--expect-revision',
			'b'.repeat(40),
			'--out',
			stale,
		]),
	).rejects.toThrow('Expected registry revision');
	await expect(readdir(stale)).rejects.toMatchObject({ code: 'ENOENT' });
	prepared[0].profile = 'stale';
	await expect(
		prepareRelease([], {
			fontFiles: repository,
			channel: 'rc',
			out: join(root, 'stale'),
		}),
	).rejects.toThrow('does not match the registry snapshot');
	vi.stubGlobal('fetch', vi.fn(registry));
	await publish(['--dry-run', '--from', out, '--offline']);
	await expect(publish(['--from', out])).rejects.toThrow('fonts:publish');
	await expect(publish([...args, '--offline'])).rejects.toThrow(
		'fonts:publish',
	);
	await expect(publish([...args, '--allow-stable'])).rejects.toThrow(
		'allow-stable',
	);
	await expect(
		publish([...args.with(3, 'stable'), '--allow-stable']),
	).rejects.toThrow('channel');
	await expect(publish(args.with(-1, '0'.repeat(64)))).rejects.toThrow(
		'Release does not match',
	);
	const path = join(out, 'manifest.json');
	const bytes = await readFile(path);
	const manifest = JSON.parse(bytes.toString());
	for (const scopes of [
		manifest.scopes.slice(1),
		[
			{
				...manifest.scopes[0],
				destination: 'fonts/fontsource/static/recursive',
			},
			manifest.scopes[1],
		],
	]) {
		await writeJson(path, { ...manifest, scopes });
		await expect(
			publish(args.with(-1, sha256(await readFile(path)))),
		).rejects.toThrow('selection does not match');
	}
	// A matching archive is not sufficient if its release would write a flat v5 path.
	manifest.scopes[0].destination = 'fonts/google/recursive';
	await writeJson(path, manifest);
	await expect(verifyRelease(out)).rejects.toThrow('destination');
	await writeFile(path, bytes);
	await writeFile(tarball(out, changed[1]), 'broken');
	await expect(publish(args)).rejects.toThrow('Integrity mismatch');
	expect(fetch).not.toHaveBeenCalled();
	expect(upload).not.toHaveBeenCalled();
});

it.each(['rc', 'stable'] as const)(
	'publishes reviewed %s bytes, recovers lost acknowledgements and retries only failed siblings',
	{ timeout: 20000 },
	async (channel) => {
		const { args, changed, releaseDigest } = await dryRun(channel);
		vi.stubGlobal('fetch', vi.fn(registry));
		await expect(publish(args.with(3, 'stable'))).rejects.toThrow(
			'allow-stable',
		);
		if (channel === 'stable') {
			args.push('--allow-stable');
		}
		const [first, second] = changed;
		const accepted = (entry: typeof first) =>
			npm.set(`/${entry.name}/${entry.version}`, {
				name: entry.name,
				version: entry.version,
				dist: { integrity: entry.integrity },
			});
		const failure = {
			status: 1,
			stderr: 'npm error code E403\nprivate detail',
		};
		upload.mockReturnValueOnce(failure).mockImplementationOnce(() => {
			accepted(second);
			return failure;
		});
		await expect(publish(args)).rejects.toThrow('E403');
		const receipt = join(out, 'publication.json');
		expect(await readJson(receipt)).toMatchObject({
			releaseDigest,
			verified: [second.name],
		});
		expect(await readFile(receipt, 'utf8')).not.toContain('private detail');
		const bytes = await readFile(tarball(out, first));
		let sent: Buffer | undefined;
		upload.mockImplementationOnce((_, argv: string[]) => {
			sent = readFileSync(argv[1]);
			accepted(first);
			return { status: 0 };
		});
		await publish(args);
		expect(sent).toEqual(bytes);
		expect(upload).toHaveBeenCalledTimes(3);
		expect(upload.mock.calls[2][1]).toEqual([
			'publish',
			expect.any(String),
			'--ignore-scripts',
			'--access',
			'public',
			'--tag',
			channel === 'rc' ? 'rc' : 'latest',
			'--provenance',
			'--registry=https://registry.npmjs.org/',
			'--@fontsource:registry=https://registry.npmjs.org/',
			'--@fontsource-variable:registry=https://registry.npmjs.org/',
		]);
		expect(await readJson(receipt)).toEqual({
			releaseDigest,
			verified: [first.name, second.name],
			failed: [],
		});
		accepted({ ...first, integrity: 'sha512-different' });
		await expect(publish(args)).rejects.toThrow('Registry integrity');
		vi.stubGlobal('fetch', async () => new Response(null, { status: 403 }));
		await expect(publish(args)).rejects.toThrow('npm returned 403');
		expect(upload).toHaveBeenCalledTimes(3);
	},
);
