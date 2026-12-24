import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { sha256 } from '../src/content.ts';
import { publishSearch, searchRecords } from '../src/search.ts';

const [operation, input, output] = process.argv.slice(2);
if (operation === 'publish') {
	const key = process.env.ALGOLIA_ADMIN_KEY;
	if (!input || !key || output) {
		throw new Error('Specify records and ALGOLIA_ADMIN_KEY');
	}
	console.log(`Indexed ${await publishSearch(input, key)} families`);
} else if (operation === 'preview' && input && !output) {
	const { records } = await searchRecords(input);
	console.log(JSON.stringify(records));
} else if (operation === 'stage' && input && output) {
	const { catalog, records } = await searchRecords(input, join(input, 'api'));
	if (!catalog) {
		throw new Error('Missing API catalog');
	}
	const { putObject } = await import('../src/r2.ts');
	const body = Buffer.from(JSON.stringify(catalog));
	const hash = sha256(body);
	await putObject({
		key: `views/sha256/${hash}`,
		sha256: hash,
		size: body.length,
		contentType: 'application/json',
		read: async () => body,
	});
	await writeFile(
		join(input, 'selection.json'),
		JSON.stringify({ catalog: hash }),
	);
	await writeFile(output, JSON.stringify(records));
} else {
	throw new Error(
		'Expected preview <metadata>, stage <metadata> <records> or publish <records>',
	);
}
