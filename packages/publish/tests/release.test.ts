import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { sha256 } from '@fontsource-utils/formats/content';
import { preparedArtifactPrefix } from '@fontsource-utils/formats/prepared-artifacts';
import { readJson } from '@fontsource-utils/packager/storage';
import { loadArtifactCatalog } from '@fontsource-utils/registry/catalog';
import {
	mockPreparedRegistry,
	recursiveFixture,
	writeJson,
} from '@fontsource-utils/registry/testing';
import { temporaryDirectory } from '@fontsource-utils/testing/files';
import { http, server } from '@fontsource-utils/testing/http';
import { mockNpmRegistry } from '@fontsource-utils/testing/npm';
import { assert, beforeEach, expect, it, vi } from 'vitest';

// Load the command guard before release code even without the package Vitest config.
import './npm.ts';
import { checkReleaseBaseline } from '../src/check-release.ts';
import { publish } from '../src/cli.ts';
import { packageTree } from '../src/confirm.ts';
import { publishRelease } from '../src/publish.ts';
import { preparePhase, prepareRelease } from '../src/release.ts';
import {
	jobRelease,
	type Release,
	tarball,
	verifyRelease,
} from '../src/tarball.ts';
import { mockPublishWaits, upload } from './npm.ts';

let root: string;
let repository: string;
let out: string;

beforeEach(async () => {
	root = await temporaryDirectory('release-proof');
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
	} finally {
		vi.unstubAllEnvs();
	}
});

it('confirms successor warnings without building active fonts or committing files', async () => {
	await writeJson(join(repository, 'metadata/published.json'), {
		abel: { static: '5.2.0' },
		recursive: { static: '5.2.0' },
	});
	await writeJson(join(repository, 'fonts/google/recursive/package.json'), {
		name: '@fontsource/recursive',
		version: '5.2.0',
	});
	const name = '@fontsource/abel';
	const message =
		'This family will no longer receive updates. Use @fontsource/recursive instead. https://fontsource.org/fonts/abel';
	const catalog = {
		revision: 'a'.repeat(40),
		ids: ['abel', 'recursive'],
		retired: { abel: { retired: true as const, replacements: ['recursive'] } },
	};
	let warning: string | undefined;
	server.use(
		http.get('https://registry.npmjs.org/@fontsource%2fabel', () =>
			Response.json({
				name,
				versions: {
					'5.2.0': { deprecated: message },
					'5.1.0': { deprecated: warning },
				},
			}),
		),
	);
	const release = await preparePhase(repository, out, {
		catalog,
		phase: 'warnings',
	});
	assert.isDefined(release);
	expect(release.changed).toEqual([]);
	expect(release.deprecations).toEqual([{ name, message }]);
	const seals = {
		release: out,
		selectionDigest: release.selection,
		releaseDigest: release.releaseDigest,
	};
	const send = () => publishRelease(out, seals);
	warning =
		'This family will no longer receive updates. Contact the designer. https://fontsource.org/fonts/abel';
	await expect(send()).rejects.toThrow('Review existing npm warning');
	expect(upload).not.toHaveBeenCalled();
	warning =
		'This family will no longer receive updates. Use @fontsource/other instead. https://fontsource.org/fonts/abel';
	upload.mockReturnValue({ exitCode: 0 });
	await send();
	expect(upload.mock.calls[0][0].slice(0, 3)).toEqual([
		'deprecate',
		'@fontsource/abel@*',
		message,
	]);
	const confirm = (dir: string) =>
		packageTree(repository, join(root, dir), seals);
	expect(await confirm('stale')).toMatchObject({ partial: true });
	warning = message;
	expect(
		await preparePhase(repository, join(root, 'retry'), {
			catalog,
			phase: 'warnings',
		}),
	).toBeUndefined();
	await send();
	expect(upload).toHaveBeenCalledTimes(1);
	expect(await confirm('confirmed')).toEqual({
		partial: false,
		targets: [],
		replaced: [],
	});
});

async function dryRun(displayName?: string) {
	const npm = mockNpmRegistry();
	await writeJson(join(repository, 'metadata/published.json'), {
		abel: { static: '5.2.0' },
	});
	const fixture = recursiveFixture();
	fixture.snapshot.families[0].provider = 'google';
	fixture.snapshot.families[0].displayName = displayName;
	const prepared = await mockPreparedRegistry(root, fixture);
	// A retired sibling remains addressable, but has no new prepared output.
	server.use(
		http.get('https://registry.npmjs.org/@fontsource%2fabel', () =>
			Response.json({
				name: '@fontsource/abel',
				versions: { '5.2.0': {} },
			}),
		),
	);
	const { revision } = fixture.snapshot;
	server.use(
		http.get('https://api.fontsource.org/v1/registry/families', () =>
			Response.json(
				[
					{ id: 'abel', deprecation: { retired: true, replacements: [] } },
					{ id: 'recursive' },
				],
				{ headers: { 'X-Registry-Revision': revision } },
			),
		),
	);
	const catalog = await loadArtifactCatalog();
	expect(catalog.ids).toContain('abel');
	const release = await preparePhase(repository, out, {
		catalog,
		phase: 'packages',
	});
	assert.isDefined(release);
	expect(release.deprecations).toEqual([]);
	expect(upload).not.toHaveBeenCalled();
	expect(await readdir(out)).toEqual(['manifest.json', 'tarballs', 'views']);

	expect(release.changed).toHaveLength(2);
	expect(release.changed[0].artifact).toEqual(prepared[0].artifact);
	const send = (digest = release.releaseDigest) =>
		publishRelease(out, {
			selectionDigest: release.selection,
			releaseDigest: digest,
		});
	return { send, prepared, npm, ...release };
}

it('does not seal a release for an invalid font even if its digest matches', async () => {
	mockNpmRegistry();
	await writeJson(join(repository, 'metadata/published.json'), {
		abel: { static: '5.2.0' },
	});
	const fixture = recursiveFixture();
	fixture.snapshot.families[0].provider = 'google';
	const [output] = await mockPreparedRegistry(root, fixture);
	const file = output.files.find(({ path }) => path.endsWith('.woff2'));
	if (!file) {
		throw new Error('Missing fixture webfont');
	}
	const body = Buffer.from('wOF2 invalid');
	const prefix = preparedArtifactPrefix(
		output.id,
		output.kind,
		output.artifact,
	);
	await writeFile(join(root, prefix, file.path), body);
	file.size = body.length;
	file.sha256 = sha256(body);

	await expect(prepareRelease(repository, out)).rejects.toThrow(
		'ots-sanitize failed',
	);
	await expect(readFile(join(out, 'manifest.json'))).rejects.toMatchObject({
		code: 'ENOENT',
	});
});

it('reconciles occupied versions and skips confirmed or excluded scopes', {
	timeout: 30000,
}, async () => {
	const {
		changed: [first],
		npm,
	} = await dryRun();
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
	await expect(retry('malformed')).rejects.toThrow('Invalid archive integrity');
	npm.set(path, { ...pkg, dist: { integrity: `sha512-${'A'.repeat(86)}==` } });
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
	const fixture = recursiveFixture();
	const [family] = fixture.snapshot.families;
	family.provider = 'google';
	family.status = 'deprecated';
	const [rebuilt] = await mockPreparedRegistry(root, fixture);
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
	const [updated] = await mockPreparedRegistry(root, fixture);
	const next = await retry('updated');
	expect(next.changed).toMatchObject([
		{ version: '6.0.1', artifact: updated.artifact },
	]);
});

it('skips a newer live registry but rejects mismatched seals and checkout pins', async () => {
	const { registry: origin } = await dryRun();
	const revision = origin?.registryRevision ?? '';
	expect(await checkReleaseBaseline(repository, out, revision)).toEqual({
		status: 'current',
	});
	await expect(
		checkReleaseBaseline(repository, out, 'b'.repeat(40)),
	).rejects.toThrow('dispatched registry revision');
	server.use(
		http.get('https://api.fontsource.org/v1/registry/revision', () =>
			Response.json({ revision: 'b'.repeat(40) }),
		),
	);
	expect(await checkReleaseBaseline(repository, out, revision)).toMatchObject({
		status: 'superseded',
	});
	await writeJson(join(repository, 'font-publish.json'), {
		packages: ['fonts/google'],
		exclude: ['@fontsource/recursive'],
	});
	await expect(checkReleaseBaseline(repository, out, revision)).rejects.toThrow(
		'Package baseline changed',
	);
	expect(upload).not.toHaveBeenCalled();
});

it('rejects missing and altered sidecars independently of archive integrity', async () => {
	const {
		changed: [entry],
	} = await dryRun('recursive');
	const path = join(out, 'views', entry.kind, `${entry.id}.json`);
	const view = JSON.parse(await readFile(path, 'utf8'));
	for (const displayName of ['Other', undefined]) {
		await writeJson(path, { ...view, displayName });
		await expect(verifyRelease(out)).rejects.toThrow('Package view mismatch');
	}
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
	prepared[0].profile = 'stale';
	await expect(prepareRelease(repository, stale)).rejects.toThrow(
		'does not match the registry snapshot',
	);
	server.resetHandlers();
	await verifyRelease(out);
	await expect(send('0'.repeat(64))).rejects.toThrow('Release does not match');
	const path = join(out, 'manifest.json');
	const bytes = await readFile(path);
	const manifest: Release = JSON.parse(bytes.toString());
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
	expect.assert(manifest.scopes[0].status === 'ready');
	manifest.scopes[0].destination = 'fonts/google/recursive';
	await writeJson(path, manifest);
	await expect(verifyRelease(out)).rejects.toThrow('destination');
	await writeFile(path, bytes);
	await writeFile(tarball(out, changed[1]), 'broken');
	await expect(send()).rejects.toThrow('Integrity mismatch');
	expect(upload).not.toHaveBeenCalled();
});

it('accepts successful uploads before npm lists them and retries only missing siblings', {
	timeout: 20000,
}, async () => {
	const { send, changed, releaseDigest, npm } = await dryRun();
	const [first, second] = changed;
	const accepted = ({ name, version, integrity }: typeof first) =>
		npm.set(`/${name}/${version}`, { name, version, dist: { integrity } });
	mockPublishWaits();
	const lookups: number[] = [];
	server.use(
		http.get('https://registry.npmjs.org/*', () => {
			lookups.push(Date.now());
		}),
	);
	const resumeAt = Date.now() + 60_000;
	upload.mockImplementation((argv) =>
		argv[1].endsWith('variable-recursive.tgz')
			? { exitCode: 0 }
			: { exitCode: 1, stderr: 'npm error code E429\nprivate detail' },
	);
	await expect(send()).rejects.toThrow('E429');
	// Only the version and latest preflight for each package, no polling.
	expect(lookups).toHaveLength(4);
	const receipt = join(out, 'publication.json');
	expect(await readJson(receipt)).toMatchObject({
		releaseDigest,
		verified: [second.name],
	});
	expect(await readFile(receipt, 'utf8')).not.toContain('private detail');
	accepted(second);
	npm.set(`/${first.name}/latest`, { name: first.name, version: '6.0.10' });
	await expect(send()).rejects.toThrow('Refusing to replace npm latest');
	// E429 pauses registry traffic before the first retry.
	expect(lookups[4]).toBeGreaterThanOrEqual(resumeAt);
	expect(upload).toHaveBeenCalledTimes(2);
	npm.set(`/${first.name}/latest`, { name: first.name, version: '6.0.0-rc.1' });
	const bytes = await readFile(tarball(out, first));
	upload.mockImplementationOnce(async (argv) => {
		expect(await readFile(argv[1])).toEqual(bytes);
		return { exitCode: 0 };
	});
	await send();
	expect(upload).toHaveBeenCalledTimes(3);
	expect(upload).toHaveBeenLastCalledWith([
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
	accepted({ ...first, integrity: second.integrity });
	await expect(send()).rejects.toThrow('Registry integrity');
	server.use(
		http.get(
			'https://registry.npmjs.org/*',
			() => new Response(null, { status: 403 }),
		),
	);
	await expect(send()).rejects.toThrow('npm returned 403');
	expect(upload).toHaveBeenCalledTimes(3);
});
