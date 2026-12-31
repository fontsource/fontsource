import { RevisionSchema } from '@fontsource-utils/formats/registry';
import { changedPaths, getGitRevision } from '@fontsource-utils/git';
import { z } from 'zod';

const planSchema = z.object({
	code: RevisionSchema,
	base: RevisionSchema,
	revision: RevisionSchema,
	files: RevisionSchema,
	full: z.boolean(),
});

// Packager changes wake publication but don't change the registry snapshot.
const snapshotInputs = [
	'.node-version',
	'mise.toml',
	'pnpm-lock.yaml',
	'pnpm-workspace.yaml',
	'registry/data',
	'packages/artifacts',
	'packages/core',
	'packages/distribution',
	'packages/formats',
	'packages/providers',
	'packages/registry-client',
	'packages/registry',
	':(exclude,glob)packages/*/*.md',
	':(exclude,glob)packages/*/tests/**',
	':(exclude,glob)packages/*/src/**/*.test.ts',
	':(exclude,glob)packages/*/src/**/__snapshots__/**',
	':(exclude,glob)packages/registry/src/fixtures/**',
	':(exclude,glob)packages/*/vitest.config.ts',
	':(exclude,glob)packages/*/tsconfig.tests.json',
	':(exclude)packages/registry/src/artifacts/maintenance.ts',
	':(exclude)packages/registry/scripts/maintain-artifacts.ts',
];

export function snapshotChanged(repository: string, from: string, to: string) {
	return changedPaths(repository, from, to, snapshotInputs).length > 0;
}

export function catalogChanged(repository: string, from: string, to: string) {
	// Search code can change without a new immutable registry revision.
	return (
		changedPaths(repository, from, to, [
			...snapshotInputs,
			'packages/catalog',
			'website/app/generated/specimens.json',
			'packages/pipeline',
			'packages/git',
			'.github/workflows/catalog.yml',
		]).length > 0
	);
}

export function planUpdate(
	repository: string,
	base: string,
	files: string,
	full: boolean,
) {
	const code = getGitRevision(repository);
	const revision =
		full || snapshotChanged(repository, base, code) ? code : base;
	return planSchema.parse({ code, base, files, revision, full });
}

export function readPlan(input: string | undefined, checkout: string) {
	const plan = planSchema.parse(JSON.parse(input ?? 'null'));
	const snapshot = plan.revision === plan.code;
	if (
		checkout !== plan.code ||
		(!snapshot && (plan.full || plan.revision !== plan.base))
	) {
		throw new Error('Catalog plan does not match the checkout');
	}
	return plan;
}
