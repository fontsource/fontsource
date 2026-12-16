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

import { mockPreparedRegistry } from '../../../registry/scripts/fixtures/prepared.ts';
import { recursiveFixture } from '../../../registry/scripts/fixtures/recursive.ts';
import { readJson, writeJson } from '../../../registry/scripts/shared.ts';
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
		packages: ['fonts/google', 'fonts/other', 'fonts/variable'],
	});
	// The existing static directory wins even after an upstream provider change.
	const existing = 'fonts/other/recursive';
	await writeJson(join(repository, existing, 'package.json'), {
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
	expect(await readdir(join(review, existing))).not.toContain('files');
	await packageTree(repository, exported, { export: true, from: review });
	expect(
		await readJson(join(exported, 'inventory/static/recursive.json')),
	).toEqual(await readJson(join(text, 'inventory/static/recursive.json')));
	await writeFile(join(review, existing, 'index.css'), 'stale');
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
				const dir = join(text, kind, id);
				return Response.json({
					id,
					kind,
					version,
					metadata: await readJson(join(dir, 'metadata.json')),
					manifest: await readJson(join(dir, 'manifest.json')),
				});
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
