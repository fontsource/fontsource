import { readJson } from '@fontsource-utils/registry/data';
import { algoliasearch } from 'algoliasearch';

import type { searchRecord } from './search.ts';

export async function publishSearch(path: string, key: string) {
	const records = (await readJson(path)) as ReturnType<typeof searchRecord>[];
	if (!records.length) {
		throw new Error('Refusing to publish an empty index');
	}

	// Randomize ranking only at publication so dry runs stay reproducible.
	for (let i = records.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[records[i].randomIndex, records[j].randomIndex] = [
			records[j].randomIndex,
			records[i].randomIndex,
		];
	}

	await algoliasearch('WNATE69PVR', key).replaceAllObjects({
		indexName: 'prod_NAME',
		objects: records,
	});
	return records.length;
}
