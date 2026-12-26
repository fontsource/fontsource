import { appendFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { getGitRevision, runGitText } from '@fontsource-utils/git';

import { checkFontFiles } from '../src/check-font-files.ts';
import { generateRegistry } from '../src/generate.ts';

const [scope, directory] = process.argv.slice(2);
if (!directory || (scope !== 'all' && scope !== 'community')) {
	throw new Error('Specify all or community and a fresh working directory');
}

// Keep complete history for provenance. Only materialize trees used for bulk reads.
function clone(repository: string, ...options: string[]) {
	const path = resolve(directory, repository.split('/')[1]);
	runGitText(directory, [
		'clone',
		'--single-branch',
		...options,
		`https://github.com/${repository}.git`,
		path,
	]);
	return { repository: path, revision: getGitRevision(path) };
}

const sparse = ['--filter=blob:none', '--sparse'];
const files = clone('fontsource/font-files', ...sparse);
if (scope === 'community') {
	await checkFontFiles(files.repository, { write: true, sparse: true });
} else {
	const summary = process.env.GITHUB_STEP_SUMMARY;
	runGitText(files.repository, ['sparse-checkout', 'set', 'sources']);
	const google = clone('google/fonts', ...sparse);
	runGitText(google.repository, [
		'sparse-checkout',
		'set',
		'ofl',
		'apache',
		'ufl',
		'axisregistry',
		'tags',
		'lang',
	]);
	await generateRegistry({
		google,
		googleIcons: clone(
			'google/material-design-icons',
			'--filter=blob:none',
			'--no-checkout',
		),
		nam: clone('googlefonts/nam-files', '--no-checkout'),
		fontFiles: files,
		report: summary ? (warning) => appendFile(summary, warning) : undefined,
	});
}

if (process.env.GITHUB_OUTPUT) {
	await appendFile(process.env.GITHUB_OUTPUT, `files=${files.revision}\n`);
}
