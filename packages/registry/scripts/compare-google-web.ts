import { parseArgs } from 'node:util';

import { compareGoogleWeb } from '../src/compare-google-web.ts';

const {
	positionals: [directory],
	values,
} = parseArgs({
	allowPositionals: true,
	options: {
		entry: { type: 'string' },
		subset: { type: 'string' },
		baseline: { type: 'string' },
	},
});
if (!directory) {
	throw new Error('Specify a package directory');
}
const { report, different } = await compareGoogleWeb(directory, values);
console.log(JSON.stringify(report, null, 2));
if (different) {
	process.exitCode = 1;
}
