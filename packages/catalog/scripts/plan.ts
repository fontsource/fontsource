import { appendFile } from 'node:fs/promises';

import {
	fetchRevision,
	getGitRevision,
	runGitText,
} from '@fontsource-utils/git';
import { planUpdate } from '@fontsource-utils/pipeline/plan';
import { liveRevision } from '@fontsource-utils/registry/catalog';
import { repositoryRoot } from '@fontsource-utils/registry/data';

function fontFilesHead() {
	return runGitText(repositoryRoot, [
		'ls-remote',
		'--exit-code',
		'https://github.com/fontsource/font-files.git',
		'refs/heads/main',
	]).split('\t')[0];
}

const checkout = process.argv[2] ?? process.env.FONT_FILES;
const { GITHUB_EVENT_NAME, FONT_FILES_REVISION } = process.env;
const full = GITHUB_EVENT_NAME === 'schedule';
if (
	!checkout &&
	(full || GITHUB_EVENT_NAME === 'workflow_dispatch') &&
	!FONT_FILES_REVISION
) {
	throw new Error('Missing font-files revision from registry sync');
}
const base = await liveRevision();
if (
	!full &&
	process.env.GITHUB_ACTIONS &&
	runGitText(repositoryRoot, ['rev-parse', '--is-shallow-repository']) ===
		'true'
) {
	fetchRevision(repositoryRoot, base);
}
const files = checkout
	? getGitRevision(checkout)
	: FONT_FILES_REVISION || fontFilesHead();
const plan = planUpdate(repositoryRoot, base, files, full);
console.log(JSON.stringify(plan));
if (process.env.GITHUB_OUTPUT) {
	await appendFile(
		process.env.GITHUB_OUTPUT,
		`plan=${JSON.stringify(plan)}\narchive=${full || plan.revision !== base}\n`,
	);
}
if (process.env.GITHUB_STEP_SUMMARY) {
	await appendFile(
		process.env.GITHUB_STEP_SUMMARY,
		`Registry: ${base} → ${plan.revision}; font-files: ${files}\n`,
	);
}
