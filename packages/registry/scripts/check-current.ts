import { liveRevision } from '../src/artifact-catalog.ts';
import {
	checkRetryInputs,
	fontFilesHead,
	readPlan,
} from '../src/catalog/update.ts';

const plan = readPlan(process.env.CATALOG_PLAN);
if (process.argv[2] === 'retry') {
	checkRetryInputs(plan.code);
} else if ((await liveRevision()) !== plan.revision) {
	throw new Error('The live registry changed; replan the catalog update');
}
// The registry read can retry for several minutes. Check the publication pin last.
if (fontFilesHead() !== plan.files) {
	throw new Error('font-files changed. Start a new catalog update.');
}
