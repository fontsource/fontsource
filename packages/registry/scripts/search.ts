import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { sha256 } from '../src/content.ts';
import { publishSearch, searchRecords } from '../src/search.ts';

const [input, path] = process.argv.slice(2);
if (input === '--publish') {
	const key = process.env.ALGOLIA_ADMIN_KEY;
	if (!path || !key) {
		throw new Error('Specify records and ALGOLIA_ADMIN_KEY');
	}
	console.log(`Indexed ${await publishSearch(path, key)} families`);
} else {
	if (!input) {
		throw new Error('Specify a metadata directory');
	}
	const { catalog, records } = await searchRecords(
		input,
		path === '--stage' ? join(input, 'api') : undefined,
	);
	if (catalog) {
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
	}
	console.log(JSON.stringify(records));
}
