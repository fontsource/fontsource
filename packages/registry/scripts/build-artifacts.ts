import { parseArgs } from 'node:util';

import { buildArtifacts } from '../src/build-artifacts.ts';

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		inputs: { type: 'string' },
		out: { type: 'string' },
		revision: { type: 'string' },
		force: { type: 'boolean' },
	},
});
const { revision, force, inputs, out } = values;
if (force && revision && !inputs && !out) {
	await buildArtifacts(positionals, { revision, force });
} else if (inputs && out && !force) {
	await buildArtifacts(positionals, { revision, inputs, out });
} else {
	throw new Error('Specify --inputs and --out or --revision and --force');
}
