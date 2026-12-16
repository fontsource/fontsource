import { parseArgs } from 'node:util';

import { checkFontFiles } from '../src/check-font-files.ts';

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		write: { type: 'boolean' },
		sparse: { type: 'boolean' },
	},
});
const [repository] = positionals;
if (
	!repository ||
	positionals.length !== 1 ||
	(values.sparse && !values.write)
) {
	throw new Error(
		'Usage: check-font-files.ts <font-files-repo> [--write [--sparse]]',
	);
}

await checkFontFiles(repository, values);
