import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { getGitRevision, runGitText } from '@fontsource-utils/git';
import { expect, it, onTestFinished } from 'vitest';

import {
	checkSnapshotInputs,
	discoveryStatus,
	releaseStatus,
} from './freshness.ts';
import { catalogChanged, planUpdate, readPlan } from './plan.ts';

async function createGitRepository(name: string) {
	const repo = await mkdtemp(join(tmpdir(), name));
	onTestFinished(() => rm(repo, { recursive: true, force: true }));
	runGitText(repo, ['init', '-q']);
	return repo;
}
async function writeFixture(repo: string, path: string, content: string) {
	await mkdir(dirname(join(repo, path)), { recursive: true });
	await writeFile(join(repo, path), content);
}
function commitAll(repo: string, message: string) {
	runGitText(repo, ['add', '.']);
	runGitText(repo, [
		'-c',
		'user.name=Test',
		'-c',
		'user.email=test@example.com',
		'commit',
		'-qm',
		message,
	]);
	return getGitRevision(repo);
}

it('pins package-only refreshes to the live registry but rebuilds changed inputs and weekly snapshots', async () => {
	const repo = await createGitRepository('catalog-update');
	await writeFile(join(repo, 'README.md'), 'base');
	const base = commitAll(repo, 'initial snapshot');
	await writeFixture(repo, 'packages/packager/src/text.ts', 'changed');
	await writeFixture(repo, 'packages/core/tests/fonts/example.ttf', 'fixture');
	await writeFixture(repo, 'packages/registry-client/README.md', 'docs');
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
	await writeFile(join(repo, 'pnpm-lock.yaml'), 'dependencies');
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
	await writeFixture(repo, 'packages/formats/src/example.ts', 'changed');
	const formats = commitAll(repo, 'change formats');
	expect(planUpdate(repo, revision, code, false).revision).toBe(formats);
	await writeFixture(repo, 'packages/providers/src/example.ts', 'changed');
	const providers = commitAll(repo, 'change providers');
	expect(planUpdate(repo, formats, code, false).revision).toBe(providers);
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
