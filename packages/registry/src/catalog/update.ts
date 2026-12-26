import { z } from 'zod';

import { repositoryRoot } from '../data.ts';
import { RevisionSchema } from '../formats/registry.ts';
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
	'packages/core/src',
	'packages/core/package.json',
	'packages/core/tsdown.config.ts',
	'.node-version',
	'mise.toml',
	'pnpm-lock.yaml',
	'pnpm-workspace.yaml',
	'registry/data',
	'packages/registry-client/src',
	'packages/registry-client/package.json',
	'packages/registry/src',
	'packages/registry/scripts',
	'packages/registry/package.json',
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
