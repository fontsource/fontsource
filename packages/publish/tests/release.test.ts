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
import timers from 'node:timers/promises';

import { sha256 } from '@fontsource-utils/formats/content';
import { readJson } from '@fontsource-utils/packager/storage';
import {
	mockPreparedRegistry,
	recursiveFixture,
	writeJson,
} from '@fontsource-utils/registry/testing';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { checkReleaseBaseline } from '../src/check-release.ts';
import { publish } from '../src/cli.ts';
import { publishRelease } from '../src/publish.ts';
import { prepareRelease } from '../src/release.ts';
import { jobRelease, tarball, verifyRelease } from '../src/tarball.ts';

// Only npm pack runs for real, always offline. Never give a test access to npm publish.
const upload = vi.hoisted(() => vi.fn());
vi.mock('tinyexec', async (original) => {
	const { x } = await original<typeof import('tinyexec')>();
	return {
		x: (command: string, args: string[], options: Parameters<typeof x>[2]) =>
			command === 'npm' && args[0] === 'pack' && args.includes('--offline')
				? x(command, args, options)
				: upload(command, args, options),
	};
});

let root: string;
let repository: string;
let out: string;
const npm = new Map<string, unknown>();
function registry(input: RequestInfo | URL) {
	const url = new URL(new Request(input).url);
	if (url.hostname !== 'registry.npmjs.org') {
		throw new Error(`Unexpected URL ${url}`);
	}
	const value = npm.get(url.pathname);
	return Promise.resolve(
		value ? Response.json(value) : new Response(null, { status: 404 }),
	);
}

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'release-proof-'));
	repository = join(root, 'font-files');
	out = join(root, 'release');
	await writeJson(join(repository, 'font-publish.json'), {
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
	vi.restoreAllMocks();
	vi.useRealTimers();
	vi.unstubAllGlobals();
	await rm(root, { recursive: true, force: true });
});

it('requires a stable, complete index and matching stamps for each v6 scope before contacting the registry', async () => {
	const run = () => prepareRelease(repository, out);
	const index = join(repository, 'metadata/published.json');
	await expect(run()).rejects.toThrow('published.json');
	await writeJson(index, { abel: { variable: '5.2.1' } });
	await expect(run()).rejects.toThrow(
		'Variable packages require a v6 or newer manifest',
	);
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

it('keeps the publication and confirmation job identities separate', () => {
	vi.stubEnv('GITHUB_REPOSITORY', 'fontsource/font-files');
	vi.stubEnv('GITHUB_REF', 'refs/heads/main');
	vi.stubEnv('GITHUB_EVENT_NAME', 'repository_dispatch');
	vi.stubEnv('RUNNER_TEMP', root);
	vi.stubEnv('RELEASE', 'a'.repeat(64));
	vi.stubEnv('SELECTION', 'b'.repeat(64));
	try {
		vi.stubEnv('GITHUB_JOB', 'confirm');
		expect(() => jobRelease('publish')).toThrow('release job');
		expect(jobRelease('confirm').release).toBe(join(root, 'release'));
		vi.stubEnv('GITHUB_JOB', 'publish');
		expect(() => jobRelease('confirm')).toThrow('release job');
		expect(jobRelease('publish').release).toBe(join(root, 'release'));
	} finally {
		vi.unstubAllEnvs();
	}
});

it('rejects manual publishing and retired flags before any I/O', async () => {
	vi.stubEnv('GITHUB_REPOSITORY', 'fontsource/fontsource');
	try {
		await expect(publish([])).rejects.toThrow('release job');
		for (const args of [
			['--from', out],
			['--dry-run', '--offline'],
			['--approve-release', 'abc'],
		]) {
			await expect(publish(args)).rejects.toThrow('Usage');
		}
		expect(upload).not.toHaveBeenCalled();
		expect(fetch).not.toHaveBeenCalled();
	} finally {
		vi.unstubAllEnvs();
	}
});

async function dryRun() {
	await writeJson(join(repository, 'metadata/published.json'), {
		abel: { static: '5.2.0' },
	});
	const { source, snapshot } = recursiveFixture();
	snapshot.families[0].provider = 'google';
	const prepared = await mockPreparedRegistry(root, source, snapshot);
	const release = await prepareRelease(repository, out, snapshot.revision);
	expect(upload).not.toHaveBeenCalled();
	expect(await readdir(out)).toEqual(['manifest.json', 'tarballs', 'views']);

	expect(release.changed).toHaveLength(2);
	expect(release.changed[0].artifact).toEqual(prepared[0].artifact);
	const send = (digest = release.releaseDigest) =>
		publishRelease(out, {
			selectionDigest: release.selection,
			releaseDigest: digest,
		});
	return { send, prepared, ...release };
}

it('reconciles occupied versions and skips confirmed or excluded scopes', {
	timeout: 30000,
}, async () => {
	const {
		changed: [first],
	} = await dryRun();
	const inputs = fetch;
	vi.stubGlobal('fetch', (input: RequestInfo | URL) =>
		new URL(new Request(input).url).hostname === 'registry.npmjs.org'
			? registry(input)
			: inputs(input),
	);
	const path = `/${first.name}/${first.version}`;
	const pkg = {
		name: first.name,
		version: first.version,
		publishHash: first.hash,
	};
	await writeJson(join(repository, 'font-publish.json'), {
		packages: ['fonts/google', 'fonts/variable'],
		exclude: ['@fontsource-variable/recursive'],
	});
	const retry = (dir: string) => prepareRelease(repository, join(root, dir));
	npm.set(path, pkg);
	await expect(retry('missing')).rejects.toThrow('Missing archive integrity');
	npm.set(path, { ...pkg, dist: { integrity: 'sha512-different' } });
	await expect(retry('conflict')).rejects.toThrow(
		'different archive integrity',
	);
	npm.set(path, { ...pkg, dist: { integrity: first.integrity } });
	expect((await retry('match')).changed).toEqual([first]);
	npm.set(`/${first.name}/latest`, { ...pkg, version: '6.0.1' });
	npm.set(`/${first.name}/6.0.1`, {
		...pkg,
		version: '6.0.1',
		publishHash: 'other',
	});
	expect((await retry('superseded')).changed).toMatchObject([
		{ version: '6.0.2' },
	]);
	npm.clear();
	npm.set(path, { ...pkg, publishHash: 'other' });
	expect((await retry('occupied')).changed).toMatchObject([
		{ version: '6.0.1' },
	]);
	await writeJson(join(repository, first.destination, 'package.json'), pkg);
	await writeJson(join(repository, 'metadata/published.json'), {
		recursive: { static: first.version },
	});
	await writeJson(
		join(repository, 'metadata/artifacts/static/recursive.json'),
		{ artifact: first.artifact },
	);
	expect((await retry('unchanged')).changed).toEqual([]);

	// A catalog-only edit changes the artifact, but not the published package.
	const { source, snapshot } = recursiveFixture();
	const [family] = snapshot.families;
	family.provider = 'google';
	family.status = 'deprecated';
	const [rebuilt] = await mockPreparedRegistry(root, source, snapshot);
	expect(rebuilt.artifact).not.toBe(first.artifact);
	const same = await retry('rebuilt');
	expect(same.changed).toEqual([]);
	expect(same.scopes).toContainEqual(
		expect.objectContaining({
			status: 'unchanged',
			artifact: first.artifact,
			hash: first.hash,
		}),
	);

	family.sourceModified = '2026-02-01';
	const [updated] = await mockPreparedRegistry(root, source, snapshot);
	const next = await retry('updated');
	expect(next.changed).toMatchObject([
		{ version: '6.0.1', artifact: updated.artifact },
	]);
});

it('rejects superseded registry and checkout pins before publication', async () => {
	const { registry: origin } = await dryRun();
	const revision = origin?.registryRevision ?? '';
	await checkReleaseBaseline(repository, out, revision);
	await expect(
		checkReleaseBaseline(repository, out, 'b'.repeat(40)),
	).rejects.toThrow('Registry revision changed');
	await writeJson(join(repository, 'font-publish.json'), {
		packages: ['fonts/google'],
		exclude: ['@fontsource/recursive'],
	});
	await expect(checkReleaseBaseline(repository, out, revision)).rejects.toThrow(
		'Package baseline changed',
	);
	vi.stubGlobal('fetch', async () =>
		Response.json({ revision: 'b'.repeat(40) }),
	);
	await expect(checkReleaseBaseline(repository, out, revision)).rejects.toThrow(
		'Registry revision changed',
	);
	expect(upload).not.toHaveBeenCalled();
});

it('rejects missing and altered sidecars independently of archive integrity', async () => {
	const {
		changed: [entry],
	} = await dryRun();
	const path = join(out, 'views', entry.kind, `${entry.id}.json`);
	await writeJson(path, {});
	await expect(verifyRelease(out)).rejects.toThrow();
	await rm(path);
	await expect(verifyRelease(out)).rejects.toThrow('recursive.json');
});

it('rejects changed selection, historical seals, stale processor and corrupt last archive before writing anything', {
	timeout: 20000,
}, async () => {
	const { send, prepared, changed } = await dryRun();
	const stale = join(root, 'stale');
	await expect(
		prepareRelease(repository, stale, 'b'.repeat(40)),
	).rejects.toThrow('Expected registry revision');
	await expect(readdir(stale)).rejects.toMatchObject({ code: 'ENOENT' });
	prepared[0].profile = 'stale';
	await expect(prepareRelease(repository, stale)).rejects.toThrow(
		'does not match the registry snapshot',
	);
	vi.stubGlobal('fetch', vi.fn(registry));
	await verifyRelease(out);
	await expect(send('0'.repeat(64))).rejects.toThrow('Release does not match');
	const path = join(out, 'manifest.json');
	const bytes = await readFile(path);
	const manifest = JSON.parse(bytes.toString());
	expect(manifest).not.toHaveProperty('channel');
	await writeJson(path, { ...manifest, channel: 'rc' });
	await expect(send(sha256(await readFile(path)))).rejects.toThrow(
		'offline verification only',
	);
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
		await expect(send(sha256(await readFile(path)))).rejects.toThrow(
			'selection does not match',
		);
	}
	// A matching archive is not sufficient if its release would write a flat v5 path.
	manifest.scopes[0].destination = 'fonts/google/recursive';
	await writeJson(path, manifest);
	await expect(verifyRelease(out)).rejects.toThrow('destination');
	await writeFile(path, bytes);
	await writeFile(tarball(out, changed[1]), 'broken');
	await expect(send()).rejects.toThrow('Integrity mismatch');
	expect(fetch).not.toHaveBeenCalled();
	expect(upload).not.toHaveBeenCalled();
});

it('publishes reviewed bytes to latest, recovers lost acknowledgements and retries only failed siblings', {
	timeout: 20000,
}, async () => {
	const { send, changed, releaseDigest } = await dryRun();
	vi.stubGlobal('fetch', vi.fn(registry));
	const [first, second] = changed;
	const accepted = (entry: typeof first) =>
		npm.set(`/${entry.name}/${entry.version}`, {
			name: entry.name,
			version: entry.version,
			dist: { integrity: entry.integrity },
		});
	vi.useFakeTimers({ toFake: ['Date'] });
	const sleep = vi
		.spyOn(timers, 'setTimeout')
		.mockImplementation(async (ms) => {
			vi.setSystemTime(Date.now() + (ms ?? 0));
			if (ms === 2000) {
				accepted(second);
			}
		});
	// Hold the first command until its sibling starts, then lose one acknowledgement.
	const both = Promise.withResolvers<void>();
	upload.mockImplementation(async (_, argv: string[]) => {
		if (upload.mock.calls.length === 2) {
			both.resolve();
		}
		await both.promise;
		const code = argv[1].endsWith('variable-recursive.tgz') ? 'E429' : 'E403';
		return { exitCode: 1, stderr: `npm error code ${code}\nprivate detail` };
	});
	await expect(send()).rejects.toThrow('E403');
	expect(sleep.mock.calls.some(([ms]) => ms === 60_000)).toBe(true);
	const receipt = join(out, 'publication.json');
	expect(await readJson(receipt)).toMatchObject({
		releaseDigest,
		verified: [second.name],
	});
	expect(await readFile(receipt, 'utf8')).not.toContain('private detail');
	npm.set(`/${first.name}/latest`, { name: first.name, version: '6.0.10' });
	await expect(send()).rejects.toThrow('Refusing to replace npm latest');
	expect(upload).toHaveBeenCalledTimes(2);
	npm.set(`/${first.name}/latest`, { name: first.name, version: '6.0.0-rc.1' });
	const bytes = await readFile(tarball(out, first));
	let sent: Buffer | undefined;
	upload.mockImplementationOnce((_, argv: string[]) => {
		sent = readFileSync(argv[1]);
		accepted(first);
		return { exitCode: 0 };
	});
	await send();
	expect(sent).toEqual(bytes);
	expect(upload).toHaveBeenCalledTimes(3);
	expect(upload.mock.calls[2][1]).toEqual([
		'publish',
		expect.any(String),
		'--ignore-scripts',
		'--access',
		'public',
		'--tag',
		'latest',
		'--provenance',
		'--fetch-retries=0',
		'--registry=https://registry.npmjs.org/',
		'--@fontsource:registry=https://registry.npmjs.org/',
		'--@fontsource-variable:registry=https://registry.npmjs.org/',
	]);
	expect(await readJson(receipt)).toEqual({
		releaseDigest,
		verified: [second.name, first.name],
		failed: [],
	});
	accepted({ ...first, integrity: 'sha512-different' });
	await expect(send()).rejects.toThrow('Registry integrity');
	vi.stubGlobal('fetch', async () => new Response(null, { status: 403 }));
	await expect(send()).rejects.toThrow('npm returned 403');
	expect(upload).toHaveBeenCalledTimes(3);
});
