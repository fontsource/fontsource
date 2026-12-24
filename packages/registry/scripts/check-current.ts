import { liveRevision } from '../src/artifact-catalog.ts';
import {
	catalogChanged,
	fontFilesHead,
	readPlan,
} from '../src/catalog/update.ts';
import { repositoryRoot } from '../src/data.ts';
import { runGitText } from '../src/git.ts';

const plan = readPlan();
if (process.argv[2] === 'retry') {
	runGitText(repositoryRoot, [
		'fetch',
		'--depth=1',
		'origin',
		'refs/heads/main',
	]);
	if (catalogChanged(repositoryRoot, plan.code, 'FETCH_HEAD')) {
		throw new Error('Catalog inputs changed. Start a new catalog update.');
	}
} else if ((await liveRevision()) !== plan.revision) {
	throw new Error('The live registry changed; replan the catalog update');
}
// The registry read can retry for several minutes. Check the publication pin last.
if (fontFilesHead() !== plan.files) {
	throw new Error('font-files changed. Start a new catalog update.');
}
