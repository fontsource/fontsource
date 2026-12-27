import { runGitText } from '@fontsource-utils/git';
import { writeFixture } from '@fontsource-utils/testing/files';
import { commitAll, createGitRepository } from '@fontsource-utils/testing/git';
import { expect, it } from 'vitest';

import {
	checkSnapshotInputs,
	discoveryStatus,
	releaseStatus,
} from './freshness.ts';
import { catalogChanged, planUpdate, readPlan } from './plan.ts';

it('pins package-only refreshes to the live registry but rebuilds changed inputs and weekly snapshots', async () => {
	const repo = await createGitRepository('catalog-update');
	await writeFixture(repo, 'README.md', 'base');
	const base = commitAll(repo, 'initial snapshot');
	await writeFixture(repo, 'packages/packager/src/text.ts', 'changed');
	await writeFixture(repo, 'packages/core/tests/fonts/example.ttf', 'fixture');
	await writeFixture(repo, 'packages/core/scripts/check-pack.mjs', 'check');
	await writeFixture(repo, 'packages/core/scripts/consumer.mts', 'consumer');
	await writeFixture(repo, 'packages/formats/tsconfig.tests.json', '{}');
	await writeFixture(
		repo,
		'packages/core/src/css/__snapshots__/font.test.ts.snap',
		'snapshot',
	);
	await writeFixture(repo, 'packages/core/vitest.config.ts', 'config');
	await writeFixture(repo, 'packages/registry/src/fixtures/abel.ts', 'fixture');
	await writeFixture(
		repo,
		'packages/registry/src/__snapshots__/accent-static.css',
		'snapshot',
	);
	await writeFixture(repo, 'packages/registry-client/README.md', 'docs');
	await writeFixture(repo, 'packages/registry/src/archive.test.ts', 'test');
	const code = commitAll(repo, 'change package rendering');
	runGitText(repo, ['remote', 'add', 'origin', repo]);
	expect(checkSnapshotInputs(repo, base).status).toBe('current');
	expect(catalogChanged(repo, base, code)).toBe(false);
	await writeFixture(repo, 'packages/catalog/src/search.ts', 'changed');
	const search = commitAll(repo, 'update search');
	expect(catalogChanged(repo, code, search)).toBe(true);
	expect(planUpdate(repo, code, search, false).revision).toBe(code);
	const plan = planUpdate(repo, base, search, false);
	expect(plan).toEqual({
		base,
		code: search,
		files: search,
		revision: base,
		full: false,
	});
	expect(readPlan(JSON.stringify(plan), search)).toEqual(plan);
	expect(() => readPlan(JSON.stringify(plan), base)).toThrow('checkout');
	expect(() =>
		readPlan(JSON.stringify({ ...plan, full: true }), search),
	).toThrow('checkout');
	expect(planUpdate(repo, base, code, true).revision).toBe(search);
	await writeFixture(repo, 'website/app/generated/specimens.json', '{}');
	const samples = commitAll(repo, 'update pairing samples');
	expect(catalogChanged(repo, search, samples)).toBe(true);
	expect(planUpdate(repo, base, code, false).revision).toBe(base);
	await writeFixture(repo, 'pnpm-lock.yaml', 'dependencies');
	const revision = commitAll(repo, 'change dependencies');
	expect(checkSnapshotInputs(repo, base).status).toBe('superseded');
	expect(checkSnapshotInputs(repo, revision).status).toBe('current');
	expect(planUpdate(repo, base, code, false)).toEqual({
		base,
		code: revision,
		files: code,
		revision,
		full: false,
	});
	let previous = revision;
	for (const name of [
		'artifacts',
		'formats',
		'providers',
		'distribution',
		'sanitizer',
	]) {
		await writeFixture(repo, `packages/${name}/src/example.ts`, 'changed');
		const current = commitAll(repo, `change ${name}`);
		expect(planUpdate(repo, previous, code, false).revision).toBe(current);
		previous = current;
	}
	expect(() => planUpdate(repo, '0'.repeat(40), code, false)).toThrow();
});

it('invalidates only consumers of the changed inputs', async () => {
	const repo = await createGitRepository('font-files');
	await writeFixture(repo, 'metadata/published.json', '{}');
	let base = commitAll(repo, 'initial index');
	await writeFixture(repo, 'fonts/other/abel/package.json', '{}');
	const unexpected = commitAll(repo, 'edit outside publication');
	expect(() => releaseStatus(repo, base, unexpected)).toThrow(
		'Package files changed',
	);
	base = unexpected;
	for (const [path, discovery, release] of [
		['scripts/verify.ts', 'current', 'current'],
		['metadata/api/fonts.json', 'current', 'current'],
		['sources/abel/font.ttf', 'current', 'superseded'],
		['font-publish.json', 'current', 'superseded'],
		['metadata/published.json', 'superseded', 'superseded'],
	] as const) {
		await writeFixture(repo, path, 'changed');
		const next = commitAll(repo, path);
		expect(discoveryStatus(repo, base, next).status, path).toBe(discovery);
		expect(releaseStatus(repo, base, next).status, path).toBe(release);
		base = next;
	}
});
