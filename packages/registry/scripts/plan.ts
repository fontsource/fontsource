import { appendFile } from 'node:fs/promises';

import { liveRevision } from '../src/artifact-catalog.ts';
import { fontFilesHead, planUpdate } from '../src/catalog/update.ts';
import { repositoryRoot } from '../src/data.ts';
import { getGitRevision, runGitText } from '../src/git.ts';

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
	runGitText(repositoryRoot, ['fetch', '--depth=1', 'origin', base]);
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
