import { RevisionSchema } from '@fontsource-utils/formats/registry';
import { z } from 'zod';

import { repositoryRoot } from '../data.ts';
import { getGitRevision, runGitText } from '../git.ts';

const planSchema = z.object({
	code: RevisionSchema,
	base: RevisionSchema,
	revision: RevisionSchema,
	files: RevisionSchema,
	full: z.boolean(),
});

// Packager changes wake publication but don't change the registry snapshot.
const inputs = [
	'.node-version',
	'mise.toml',
	'pnpm-lock.yaml',
	'pnpm-workspace.yaml',
	'registry/data',
	'packages/core',
	'packages/formats',
	'packages/providers',
	'packages/registry-client',
	'packages/registry',
	':(exclude,glob)packages/*/*.md',
	':(exclude,glob)packages/*/tests/**',
];

function catalogChanged(repository: string, from: string, to: string) {
	return Boolean(
		runGitText(repository, [
			'diff',
			'--name-only',
			'--no-renames',
			from,
			to,
			'--',
			...inputs,
		]),
	);
}

export function fontFilesHead() {
	return RevisionSchema.parse(
		runGitText(repositoryRoot, [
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
	const revision = full || catalogChanged(repository, base, code) ? code : base;
	return planSchema.parse({ code, base, files, revision, full });
}

export function readPlan(
	input: string | undefined,
	checkout = getGitRevision(repositoryRoot),
) {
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

export function checkRetryInputs(code: string) {
	runGitText(repositoryRoot, [
		'fetch',
		'--depth=1',
		'origin',
		'refs/heads/main',
	]);
	if (catalogChanged(repositoryRoot, code, 'FETCH_HEAD')) {
		throw new Error('Catalog inputs changed. Start a new catalog update.');
	}
}
