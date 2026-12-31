import { parseArgs } from 'node:util';

import {
	assertGitPathClean,
	getGitRevision,
	openGitTree,
} from '@fontsource-utils/git';

import { registryData } from '../src/data.ts';
import {
	auditRfn,
	auditSubmission,
	readGrants,
	readRfnRecords,
} from '../src/rfn.ts';

const { positionals, values } = parseArgs({
	allowPositionals: true,
	options: { source: { type: 'string' }, requests: { type: 'boolean' } },
});
const [repository, ...selected] = positionals;
if (
	!repository ||
	(values.requests && (values.source !== undefined || selected.length)) ||
	(values.source !== undefined && (!values.source || selected.length))
) {
	throw new Error(
		'Usage: mise run audit-rfn <font-files-repo> [provider/id ... | --source id | --requests]',
	);
}

assertGitPathClean(repository, 'rfn');
const revision = getGitRevision(repository);
if (values.requests) {
	const records = readRfnRecords(openGitTree(repository, revision, ['rfn']));
	console.log('reference\tstatus\tsent\tgranted\tfamilies\tmerged-into');
	for (const [reference, record] of records) {
		console.log(
			[
				reference,
				record.status,
				'sent' in record ? record.sent : '',
				record.status === 'approved' ? record.granted : '',
				record.status === 'merged' ? '' : record.families.join(','),
				record.status === 'merged' ? record.into : '',
			].join('\t'),
		);
	}
} else {
	const grants = readGrants(repository, revision);
	const rows = values.source
		? [await auditSubmission(repository, grants, values.source)]
		: await auditRfn(registryData, grants, selected);
	console.log('family\tstatus\tgrants\tmatched-names');
	for (const { key, status, grants, matchedNames } of rows) {
		console.log(
			[key, status, grants.join(','), matchedNames?.join(', ')].join('\t'),
		);
	}
}
