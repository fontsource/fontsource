import { parseArgs } from 'node:util';

import { buildArtifacts } from '../src/build-artifacts.ts';

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		inputs: { type: 'string' },
		out: { type: 'string' },
		'registry-url': { type: 'string' },
		revision: { type: 'string' },
		upload: { type: 'boolean', default: false },
		'skip-current': { type: 'boolean', default: false },
		stage: { type: 'string' },
		base: { type: 'string' },
	},
});
if (!values.inputs || !values.out) {
	throw new Error('Specify --inputs and --out directories');
}
await buildArtifacts(positionals, {
	inputs: values.inputs,
	out: values.out,
	registryUrl: values['registry-url'],
	revision: values.revision,
	upload: values.upload,
	skipCurrent: values['skip-current'],
	stage: values.stage,
	base: values.base,
});
