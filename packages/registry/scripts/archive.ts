import { appendFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

import { archiveRegistry } from '../src/archive.ts';

const { values } = parseArgs({
	options: {
		base: { type: 'string' },
		full: { type: 'boolean' },
		stage: { type: 'boolean' },
		promote: { type: 'string' },
	},
});
if (!values.base) {
	throw new Error('Specify --base <revision>');
}
const matrix = await archiveRegistry({
	...values,
	base: values.base,
	indexed: process.env.REGISTRY_INDEXED_VIEWS === 'true',
});
if (matrix?.include.length && process.env.GITHUB_OUTPUT) {
	await appendFile(
		process.env.GITHUB_OUTPUT,
		`matrix=${JSON.stringify(matrix)}\n`,
	);
}
