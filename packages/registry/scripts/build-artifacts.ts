import { parseArgs } from 'node:util';

import { buildArtifacts } from '../src/build-artifacts.ts';

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		inputs: { type: 'string' },
		out: { type: 'string' },
		revision: { type: 'string' },
		repair: { type: 'boolean' },
	},
});
const { revision, repair, inputs, out } = values;
if (repair && revision && !inputs && !out) {
	await buildArtifacts(positionals, { revision, repair });
} else if (inputs && out && !repair) {
	await buildArtifacts(positionals, { revision, inputs, out });
} else {
	throw new Error('Specify --inputs and --out or --revision and --repair');
}
