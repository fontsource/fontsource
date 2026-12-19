import {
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

import { expect, it, onTestFinished, vi } from 'vitest';

import { mockPreparedRegistry } from '../../registry/src/fixtures/prepared.ts';
import { recursiveFixture } from '../../registry/src/fixtures/recursive.ts';
import { readJson, sha256, writeJson } from '../../registry/src/shared.ts';
import { loadBaseline } from '../src/baseline.ts';
import { packageTree } from '../src/package-tree.ts';
import { prepareRelease } from '../src/release.ts';
import { verifyRelease } from '../src/tarball.ts';

// Use a small real variable font with the named and sliced layout of CJK families.
function slicedRecursive() {
	const { source, snapshot } = recursiveFixture();
	const [family] = snapshot.families;
	family.provider = 'google';
	family.license = {
		...family.license,
		attribution: 'Original authors, with Reserved Font Name “Example”.',
	};
	const characters = {
		...family.distribution.characters,
		slicing: 'digits',
		slicingSubset: 'latin',
	};
	family.distribution.characters = characters;
	const digits = {
		id: 'digits',
		ranges: [],
		slices: [
			{ id: '7', ranges: [['30', '34']] },
			{ id: '12', ranges: [['35', '39']] },
		],
	};
	return {
		source,
		family,
		snapshot: { ...snapshot, subsets: { ...snapshot.subsets, digits } },
	};
}

it('round-trips a review and stages only independently confirmed scopes from the sealed release', {
	timeout: 20_000,
}, async () => {
	const root = await mkdtemp(join(tmpdir(), 'package-tree-'));
	onTestFinished(() => {
		vi.unstubAllGlobals();
		return rm(root, { recursive: true, force: true });
	});
	const repository = join(root, 'font-files');
	const published = 'metadata/published.json';
	const baseline = {
		recursive: { static: '5.2.0', variable: '5.2.1' },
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
		providerLayout: true,
		packages: ['fonts/google', 'fonts/other', 'fonts/variable'],
	});
	const destination = 'fonts/google/static/recursive';
	await writeJson(join(repository, 'fonts/other/recursive/package.json'), {
		name: '@fontsource/recursive',
		version: '5.2.0',
	});
	await writeJson(join(repository, 'fonts/variable/recursive/package.json'), {
		name: '@fontsource-variable/recursive',
		version: '5.2.1',
	});
	await mkdir(join(repository, 'fonts/google'));
	const { source, family, snapshot } = slicedRecursive();
	await mockPreparedRegistry(root, source, snapshot);
	const out = join(root, 'release');
	const entries = await prepareRelease([], {
		fontFiles: repository,
		channel: 'stable',
		out,
		cache: join(root, 'cache'),
	});
	expect({
		selection: entries.map(({ name, version, destination }) => ({
			name,
			version,
			destination,
		})),
		archives: (await readdir(join(out, 'tarballs'), { recursive: true }))
			.map((path) => path.replaceAll('\\', '/'))
			.sort(),
	}).toMatchSnapshot();
	const report = join(out, 'publication.json');
	const text = join(root, 'text');
	const { releaseDigest, selection } = await verifyRelease(
		out,
		undefined,
		text,
	);
	const variable = join(text, 'variable/recursive');
	const css = await readFile(join(variable, 'index.css'), 'utf8');
	expect(css).toContain('recursive-latin-wght-normal-7.woff2');
	expect(css).toContain('recursive-latin-wght-normal-12.woff2');
	expect(css).not.toContain('recursive-latin-wght-normal.woff2');
	expect(
		await readJson(join(text, 'inventory/variable/recursive.json')),
	).toMatchObject({
		files: {
			'files/recursive-latin-wght-normal.woff2': { size: expect.any(Number) },
		},
	});
	for (const { kind, name } of entries) {
		const dir = join(text, kind, 'recursive');
		expect(await readFile(join(dir, 'LICENSE'), 'utf8')).toBe(
			family.license.text,
		);
		const readme = await readFile(join(dir, 'README.md'), 'utf8');
		expect(readme).toContain(family.license.attribution);
		expect(readme).toContain(`%24.${kind}.npmDownloadMonthly`);
		expect(readme).toContain(`%24.${kind}.npmDownloadTotal`);
		const descriptor = JSON.parse(
			await readFile(join(dir, 'package.json'), 'utf8'),
		);
		const summary = JSON.parse(
			await readFile(
				join(root, 'package-views', `${descriptor.fontsource}.json`),
				'utf8',
			),
		);
		const view = JSON.parse(
			await readFile(join(out, 'views', kind, 'recursive.json'), 'utf8'),
		);
		expect(summary.metadata).toEqual(view.metadata);
		expect(summary.manifestHash).toEqual(sha256(JSON.stringify(view.manifest)));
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
		approveRelease: releaseDigest,
		approveSelection: selection ?? '',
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
	await writeJson(report, receipt);
	await expect(
		packageTree(repository, overlay, {
			...release,
			approveSelection: '0'.repeat(64),
		}),
	).rejects.toThrow('selection does not match');

	const review = join(root, 'review');
	const exported = join(root, 'exported');
	await writeJson(join(repository, published), {
		recursive: { static: '0.0.0-stage' },
	});
	await expect(confirmTree()).rejects.toThrow();
	await packageTree(repository, review, { from: text });
	await writeJson(join(repository, published), baseline);
	expect(await readdir(join(review, destination))).not.toContain('files');
	await packageTree(repository, exported, { export: true, from: review });
	expect(
		await readJson(join(exported, 'inventory/static/recursive.json')),
	).toEqual(await readJson(join(text, 'inventory/static/recursive.json')));
	await writeFile(join(review, destination, 'index.css'), 'stale');
	await expect(
		packageTree(repository, overlay, { export: true, from: review }),
	).rejects.toThrow('stale index.css');
	await rm(join(review, 'metadata/artifacts/static/recursive.json'));
	await expect(
		packageTree(repository, overlay, { export: true, from: review }),
	).rejects.toThrow('recursive.json');

	// Simulate an accepted static upload that is not yet the verified latest tarball.
	let apiReady = false;
	let staticReady = false;
	vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
		const { pathname } = new URL(new Request(input).url);
		for (const { id, kind, name, version, integrity } of entries) {
			if (pathname === `/${name}/latest`) {
				return Response.json({
					name,
					version,
					dist: {
						integrity: kind === 'static' && !staticReady ? 'wrong' : integrity,
					},
				});
			}
			if (pathname === `/v1/packages/${id}/${kind}/${version}`) {
				if (!apiReady) {
					return new Response(null, { status: 503 });
				}
				const { metadata, manifest } = JSON.parse(
					await readFile(join(text, 'inventory', kind, `${id}.json`), 'utf8'),
				);
				return Response.json({ id, kind, version, metadata, manifest });
			}
		}
		throw new Error(`Unexpected request ${input}`);
	});
	await expect(confirmTree()).rejects.toThrow('No confirmed packages to stage');
	apiReady = true;
	await confirmTree();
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
	).toMatchSnapshot();
	expect(await readJson(join(repository, published))).toEqual(baseline);
	// Before adopting, retry from the same frozen checkout with the same approvals.
	staticReady = true;
	const complete = join(root, 'complete');
	await packageTree(repository, complete, release);
	expect(await readJson(join(complete, published))).toEqual({
		...baseline,
		recursive: { static: '6.0.0', variable: '6.0.0' },
	});
	await rm(join(repository, 'fonts/variable/recursive'), { recursive: true });
	await cp(overlay, repository, { recursive: true });
	const confirmed = join(root, 'confirmed');
	await packageTree(repository, confirmed, { export: true });
	expect(await readdir(confirmed)).toEqual(['inventory', 'variable']);
	await expect(
		packageTree(repository, join(root, 'stale'), release),
	).rejects.toThrow('current font-files baseline');
	const retry = await prepareRelease([], {
		fontFiles: repository,
		channel: 'stable',
		out: join(root, 'retry'),
		packages: text,
		cache: join(root, 'cache'),
		offline: true,
	});
	expect(retry.map((entry) => entry.name)).toEqual(['@fontsource/recursive']);
	expect(
		(await readdir(root)).filter((name) =>
			name.startsWith('.fontsource-build-'),
		),
	).toEqual([]);
});

it('migrates each flat scope once and rejects duplicate or relocated packages', async () => {
	const repo = await mkdtemp(join(tmpdir(), 'layout-'));
	onTestFinished(() => rm(repo, { recursive: true, force: true }));
	await writeJson(join(repo, 'font-publish.json'), {
		providerLayout: true,
		packages: ['fonts/google', 'fonts/variable', 'fonts/other'],
	});
	const descriptor = { name: '@fontsource/recursive', version: '5.2.0' };
	const flat = join(repo, 'fonts/google/recursive');
	await writeJson(join(flat, 'package.json'), descriptor);
	await writeJson(join(repo, 'fonts/google/variable/recursive/package.json'), {
		name: '@fontsource-variable/recursive',
		version: '6.0.0',
	});
	const read = () => loadBaseline(repo, { index: 'ignore' });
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
	expect(() => base.destination('recursive', 'variable', 'fontsource')).toThrow(
		'Provider changed',
	);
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
	await expect(read()).rejects.toThrow('Duplicate package');
	await rm(flat, { recursive: true });
	await writeJson(nested, {
		...descriptor,
		name: '@fontsource-variable/recursive',
	});
	await expect(read()).rejects.toThrow('Unexpected package directory');
});
