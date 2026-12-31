import { execFileSync } from 'node:child_process';
import {
	cp,
	mkdtempDisposable,
	readdir,
	readFile,
	rm,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { sha256 } from '@fontsource-utils/formats/content';
import { readJson } from '@fontsource-utils/packager/storage';
import {
	mockPreparedRegistry,
	slicedRecursiveFixture,
	writeJson,
} from '@fontsource-utils/registry/testing';
import { http, server } from '@fontsource-utils/testing/http';
import { mockNpmRegistry } from '@fontsource-utils/testing/npm';
import { expect, it } from 'vitest';

import { loadBaseline } from '../src/baseline.ts';
import { packageTree } from '../src/confirm.ts';
import { stagePreviews } from '../src/dry-run.ts';
import { prepareRelease } from '../src/release.ts';
import { stagePackages } from '../src/stage.ts';
import { verifyCheckout } from '../src/verify.ts';
import { mockPublishWaits } from './npm.ts';

it('stages and verifies only independently confirmed scopes from the sealed release', {
	timeout: 20_000,
}, async () => {
	await using temp = await mkdtempDisposable(join(tmpdir(), 'package-tree-'));
	const root = temp.path;
	const npm = mockNpmRegistry();
	const repository = join(root, 'font-files');
	const published = 'metadata/published.json';
	const baseline = {
		recursive: { static: '5.2.0' },
		untouched: { static: '5.1.0' },
	};
	await writeJson(join(repository, published), baseline);
	await writeJson(join(repository, 'metadata/fontsource.json'), {
		recursive: { lastModified: '2026-02-01' },
	});
	await writeJson(join(repository, 'FONTLIST.json'), {
		recursive: '2026-02-01',
		untouched: '2024-01-01',
	});
	await writeJson(join(repository, 'font-publish.json'), {
		packages: ['fonts/google', 'fonts/other', 'fonts/variable'],
	});
	await writeJson(join(repository, 'fonts/other/recursive/package.json'), {
		name: '@fontsource/recursive',
		version: '5.2.0',
	});
	await writeJson(
		join(repository, 'fonts/google/variable/recursive/package.json'),
		{
			name: '@fontsource-variable/recursive',
			version: '6.0.0',
		},
	);
	await writeJson(join(repository, 'fonts/google/untouched/package.json'), {
		name: '@fontsource/untouched',
		version: '5.1.0',
	});
	const fixture = slicedRecursiveFixture();
	const [family] = fixture.snapshot.families;
	family.provider = 'google';
	family.displayName = 'recursive';
	family.license.attribution =
		'Original authors, with Reserved Font Name “Example”.';
	await mockPreparedRegistry(root, fixture);
	const out = join(root, 'release');
	const {
		changed: entries,
		releaseDigest,
		selection,
	} = await prepareRelease(repository, out);
	expect({
		selection: entries.map(({ name, version, destination }) => ({
			name,
			version,
			destination,
		})),
		archives: (await readdir(join(out, 'tarballs'), { recursive: true }))
			.map((path) => path.replaceAll('\\', '/'))
			.sort(),
	}).toMatchSnapshot('release');
	const report = join(out, 'publication.json');
	const text = join(out, 'generated');
	expect(await readdir(text)).toEqual(['fonts', 'metadata']);
	expect(await readdir(join(text, 'metadata'))).toEqual(['artifacts']);
	await cp(text, repository, { recursive: true });
	await verifyCheckout(repository);
	const variable = join(text, 'fonts/google/variable/recursive');
	expect(await readdir(variable)).not.toContain('files');
	expect(
		await readJson(join(text, 'metadata/artifacts/variable/recursive.json')),
	).toMatchObject({
		files: {
			'files/recursive-japanese-wght-normal.woff2': {
				size: expect.any(Number),
			},
		},
	});
	for (const { kind, name } of entries) {
		const dir = join(text, 'fonts/google', kind, 'recursive');
		await expect(
			await readFile(join(dir, 'index.css'), 'utf8'),
		).toMatchFileSnapshot(`./__snapshots__/sliced-${kind}.css`);
		expect(await readFile(join(dir, 'LICENSE'), 'utf8')).toBe(
			family.license.text,
		);
		const readme = await readFile(join(dir, 'README.md'), 'utf8');
		expect(readme).toContain('# Fontsource recursive');
		expect(readme).toContain('Self-host [recursive]');
		expect(readme).toContain(
			kind === 'variable'
				? 'font-family: "Recursive Variable";'
				: 'font-family: "Recursive";',
		);
		expect(readme).toContain(family.license.attribution);
		expect(readme).toContain(`%24.${kind}.npmDownloadMonthly`);
		expect(readme).toContain(`%24.${kind}.npmDownloadTotal`);
		const descriptor: {
			fontsource: string;
			repository: { directory: string };
			keywords: string[];
		} = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
		const summary: { metadata: unknown; manifestHash: string } = JSON.parse(
			await readFile(
				join(root, 'package-views', `${descriptor.fontsource}.json`),
				'utf8',
			),
		);
		const view: { metadata: unknown; manifest: unknown } = JSON.parse(
			await readFile(join(out, 'views', kind, 'recursive.json'), 'utf8'),
		);
		expect(summary.metadata).toEqual(view.metadata);
		expect(summary.manifestHash).toEqual(sha256(JSON.stringify(view.manifest)));
		expect(descriptor).toMatchObject({
			description: 'Self-host the recursive font.',
		});
		expect(descriptor.repository.directory).toBe(
			`fonts/google/${kind}/recursive`,
		);
		expect(descriptor.keywords.includes('variable')).toBe(kind === 'variable');
		expect(readme).toContain(`import '${name}'`);
	}
	const receipt = {
		releaseDigest,
		verified: entries.map((entry) => entry.name),
		failed: [],
	};
	const release = {
		release: out,
		releaseDigest,
		selectionDigest: selection,
	};
	const overlay = join(root, 'overlay');
	const confirmTree = () => packageTree(repository, overlay, release);
	await expect(confirmTree()).rejects.toThrow('publication.json');
	await writeJson(report, { ...receipt, releaseDigest: '0'.repeat(64) });
	await expect(confirmTree()).rejects.toThrow('Wrong publication receipt');
	await writeJson(report, {
		...receipt,
		verified: [entries[0].name, entries[0].name],
	});
	await expect(confirmTree()).rejects.toThrow('Invalid publication receipt');
	await writeJson(report, { ...receipt, verified: [entries[1].name] });
	await expect(confirmTree()).rejects.toThrow('Invalid publication receipt');
	await writeJson(report, {
		releaseDigest,
		verified: [],
		failed: entries.map(({ name }) => ({ name, message: 'Not visible' })),
	});
	await expect(confirmTree()).rejects.toThrow(
		'No packages verified on npm (2 unconfirmed)',
	);
	await writeJson(report, receipt);
	await expect(
		packageTree(repository, overlay, {
			...release,
			selectionDigest: '0'.repeat(64),
		}),
	).rejects.toThrow('selection does not match');

	// Simulate an accepted static upload that is not yet the verified latest tarball.
	let apiReady = false;
	const setLatest = (
		entry: (typeof entries)[number],
		integrity = entry.integrity,
	) =>
		npm.set(`/${entry.name}/latest`, {
			name: entry.name,
			version: entry.version,
			dist: { integrity },
		});
	for (const entry of entries) {
		const { id, kind, version } = entry;
		setLatest(
			entry,
			kind === 'static' ? `sha512-${'A'.repeat(86)}==` : entry.integrity,
		);
		server.use(
			http.get(
				`https://api.fontsource.org/v1/packages/${id}/${kind}/${version}`,
				async () => {
					if (!apiReady) {
						return new Response(null, { status: 503 });
					}
					const { metadata, manifest } = JSON.parse(
						await readFile(
							join(text, 'metadata/artifacts', kind, `${id}.json`),
							'utf8',
						),
					);
					return Response.json({ id, kind, version, metadata, manifest });
				},
			),
		);
	}
	await expect(confirmTree()).rejects.toThrow('No confirmed packages to stage');
	apiReady = true;
	const changes = await confirmTree();
	expect(changes.partial).toBe(true);
	expect(await readJson(join(overlay, published))).toEqual({
		...baseline,
		recursive: { static: '5.2.0', variable: '6.0.0' },
	});
	expect(await readJson(join(overlay, 'FONTLIST.json'))).toEqual({
		recursive: '2026-02-01',
		untouched: '2024-01-01',
	});
	expect(
		(await readdir(overlay, { recursive: true }))
			.map((path) => path.replaceAll('\\', '/'))
			.sort(),
	).toMatchSnapshot('confirmed overlay');
	expect(await readJson(join(repository, published))).toEqual(baseline);
	// Before adopting, retry from the same frozen checkout with the same seals.
	const staticEntry = entries.find((entry) => entry.kind === 'static');
	expect.assert(staticEntry);
	// A missing latest must still fail closed once the wait budget runs out.
	mockPublishWaits();
	npm.delete(`/${staticEntry.name}/latest`);
	const incomplete = await packageTree(
		repository,
		join(root, 'missing'),
		release,
	);
	expect(incomplete.partial).toBe(true);
	// npm accepted the upload, but latest still points at the previous version.
	setLatest(staticEntry);
	server.use(
		http.get(
			`https://registry.npmjs.org/${staticEntry.name}/latest`,
			() => Response.json({ name: staticEntry.name, version: '5.2.0' }),
			{ once: true },
		),
	);
	const complete = join(root, 'complete');
	await packageTree(repository, complete, release);
	expect(await readJson(join(complete, published))).toEqual({
		...baseline,
		recursive: { static: '6.0.0', variable: '6.0.0' },
	});

	// A checkout containing only descriptors must still replace the full Git tree.
	const git = (...args: string[]) =>
		execFileSync('git', args, { cwd: repository, encoding: 'utf8' });
	const obsolete = 'fonts/google/variable/recursive/obsolete.css';
	await writeFile(join(repository, obsolete), 'old');
	git('init', '-q');
	git('add', '.');
	git(
		'-c',
		'user.name=test',
		'-c',
		'user.email=test@example.org',
		'commit',
		'-qm',
		'baseline',
	);
	git(
		'sparse-checkout',
		'set',
		'--no-cone',
		'/font-publish.json',
		'/FONTLIST.json',
		'/metadata/',
		'/fonts/*/*/package.json',
		'/fonts/*/*/*/package.json',
	);
	await stagePackages(repository, overlay, changes.replaced, [
		...changes.targets,
		'FONTLIST.json',
		published,
	]);
	const index = git('ls-files').split('\n');
	expect(index).toContain('fonts/google/variable/recursive/index.css');
	expect(index).not.toContain(obsolete);
	expect(index).toContain('fonts/other/recursive/package.json');
	expect(JSON.parse(git('show', `:${published}`))).toHaveProperty('recursive', {
		static: '5.2.0',
		variable: '6.0.0',
	});
	git('sparse-checkout', 'disable');
	await verifyCheckout(repository);

	// A subsequent dry run can remove the static preview but must not overwrite
	// the confirmed variable edition, even when a new version is ready.
	await writeFile(join(variable, 'index.css'), 'new version');
	const base = await loadBaseline(repository);
	await stagePreviews(repository, out, {
		base,
		changed: entries.filter((entry) => entry.kind === 'variable'),
	});
	await expect(
		readFile(join(repository, 'fonts/google/static/recursive/package.json')),
	).rejects.toMatchObject({ code: 'ENOENT' });
	await expect(
		readFile(join(repository, 'metadata/artifacts/static/recursive.json')),
	).rejects.toMatchObject({ code: 'ENOENT' });
	expect(
		await readJson(join(repository, 'fonts/other/recursive/package.json')),
	).toMatchObject({ version: '5.2.0' });
	await verifyCheckout(repository);
	await writeFile(
		join(repository, 'fonts/google/variable/recursive/index.css'),
		'stale',
	);
	await expect(verifyCheckout(repository)).rejects.toThrow('stale index.css');
	await rm(join(repository, 'metadata/artifacts/variable/recursive.json'));
	await expect(verifyCheckout(repository)).rejects.toThrow('recursive.json');
	await expect(
		packageTree(repository, join(root, 'stale'), release),
	).rejects.toThrow('current font-files baseline');
	expect(
		(await readdir(root)).filter((name) =>
			name.startsWith('.fontsource-build-'),
		),
	).toEqual([]);
});

it('allows text provider moves but rejects duplicate packages and icon takeovers', async () => {
	await using temp = await mkdtempDisposable(join(tmpdir(), 'layout-'));
	const repo = temp.path;
	await writeJson(join(repo, 'font-publish.json'), {
		packages: ['fonts/google', 'fonts/variable', 'fonts/other'],
	});
	const descriptor = { name: '@fontsource/recursive', version: '5.2.0' };
	const flat = join(repo, 'fonts/google/recursive');
	await writeJson(join(flat, 'package.json'), descriptor);
	await writeJson(join(repo, 'fonts/google/variable/recursive/package.json'), {
		name: '@fontsource-variable/recursive',
		version: '6.0.0',
	});
	await writeJson(join(repo, 'metadata/published.json'), {
		recursive: { static: '5.2.0' },
	});
	const read = () => loadBaseline(repo);
	const base = await read();
	expect(base.destination('recursive', 'static', 'google')).toBe(
		'fonts/google/static/recursive',
	);
	expect(base.destination('recursive', 'variable', 'google')).toBe(
		'fonts/google/variable/recursive',
	);
	expect(base.destination('dindot', 'static', 'fontsource')).toBe(
		'fonts/fontsource/static/dindot',
	);
	expect(base.destination('icons', 'variable', 'google-icons')).toBe(
		'fonts/google-icons/variable/icons',
	);
	expect(base.destination('recursive', 'variable', 'fontsource')).toBe(
		'fonts/fontsource/variable/recursive',
	);
	expect(
		base.replacedPaths([{ name: '@fontsource-variable/recursive' }]),
	).toEqual(['fonts/google/variable/recursive']);
	expect(() =>
		base.destination('recursive', 'variable', 'google-icons'),
	).toThrow('Provider changed');
	expect(() => base.destination('unknown', 'static', '..')).toThrow(
		'Unsupported provider',
	);
	await writeJson(join(flat, 'package.json'), {
		...descriptor,
		version: '6.0.0',
	});
	await expect(read()).rejects.toThrow('Unexpected package directory');
	await writeJson(join(flat, 'package.json'), descriptor);
	const nested = join(repo, 'fonts/google/static/recursive/package.json');
	await writeJson(nested, descriptor);
	await expect(read()).rejects.toThrow('Unexpected package directory');
	await rm(flat, { recursive: true });
	await writeJson(nested, { ...descriptor, version: '6.0.0' });
	await expect(read()).rejects.toThrow(
		'Unconfirmed descriptor: @fontsource/recursive',
	);
	await writeJson(nested, {
		...descriptor,
		name: '@fontsource-variable/recursive',
	});
	await expect(read()).rejects.toThrow('Unexpected package directory');
});
