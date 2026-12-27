import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { registryData } from '../src/data.ts';
import {
	auditRfn,
	auditSubmission,
	readGrants,
	rfnDirectory,
} from '../src/rfn.ts';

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

const files = readdirSync(join(repository, rfnDirectory), {
	withFileTypes: true,
});
const grants = readGrants(
	files.map((file) => {
		if (!file.isFile()) {
			throw new Error(`Unexpected RFN entry: ${file.name}`);
		}
		return `${rfnDirectory}/${file.name}`;
	}),
	(path) => readFileSync(join(repository, path), 'utf8'),
);
const rows = values.source
	? [await auditSubmission(repository, grants, values.source)]
	: await auditRfn(registryData, grants, selected);
console.log('family\tstatus\tgrants\tfingerprint');
for (const { key, status, grants, fingerprint } of rows) {
	console.log([key, status, grants.join(','), fingerprint].join('\t'));
}
