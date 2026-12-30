import { RevisionSchema } from '@fontsource-utils/formats/registry';
import {
	changedPaths,
	getGitRevision,
	runGitText,
} from '@fontsource-utils/git';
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
			'packages/pipeline',
			'packages/git',
			'.github/workflows/catalog.yml',
		]).length > 0
	);
}

export function fontFilesHead(repository: string) {
	return RevisionSchema.parse(
		runGitText(repository, [
			'ls-remote',
			'--exit-code',
			'https://github.com/fontsource/font-files.git',
			'refs/heads/main',
		]).split('\t')[0],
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
