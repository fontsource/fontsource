import { parseArgs } from 'node:util';

import { assertGitPathClean, getGitRevision } from '@fontsource-utils/git';

import { registryData } from '../src/data.ts';
import { auditRfn, auditSubmission, readGrants } from '../src/rfn.ts';

const { positionals, values } = parseArgs({
	allowPositionals: true,
	options: { source: { type: 'string' } },
});
const [repository, ...selected] = positionals;
if (
	!repository ||
	(values.source !== undefined && (!values.source || selected.length))
) {
	throw new Error(
		'Usage: mise run audit-rfn <font-files-repo> [provider/id ... | --source id]',
	);
}

assertGitPathClean(repository, 'rfn');
const grants = readGrants(repository, getGitRevision(repository));
const rows = values.source
	? [await auditSubmission(repository, grants, values.source)]
	: await auditRfn(registryData, grants, selected);
console.log('family\tstatus\tgrants');
for (const { key, status, grants } of rows) {
	console.log([key, status, grants.join(',')].join('\t'));
}
