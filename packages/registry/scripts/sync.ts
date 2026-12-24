import { resolve } from 'node:path';

import { checkFontFiles } from '../src/check-font-files.ts';
import { generateRegistry } from '../src/generate.ts';
import { getGitRevision, runGitText } from '../src/git.ts';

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
	return [path, getGitRevision(path)] as const;
}

const sparse = ['--filter=blob:none', '--sparse'];
const files = clone('fontsource/font-files', ...sparse);
if (scope === 'community') {
	await checkFontFiles(files[0], { write: true, sparse: true });
} else {
	if (process.env.GITHUB_STEP_SUMMARY) {
		process.env.REGISTRY_SYNC_SUMMARY = process.env.GITHUB_STEP_SUMMARY;
	}
	runGitText(files[0], ['sparse-checkout', 'set', 'sources']);
	const google = clone('google/fonts', ...sparse);
	runGitText(google[0], [
		'sparse-checkout',
		'set',
		'ofl',
		'apache',
		'ufl',
		'axisregistry',
		'tags',
		'lang',
	]);
	await generateRegistry(
		...google,
		...clone(
			'google/material-design-icons',
			'--filter=blob:none',
			'--no-checkout',
		),
		...clone('googlefonts/nam-files', '--no-checkout'),
		...files,
	);
}
