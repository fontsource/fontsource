import { readJson } from '@fontsource-utils/registry/data';
import { algoliasearch } from 'algoliasearch';

import { type discoveryRecords, retirementRulePrefix } from './search.ts';

export async function publishSearch(path: string, key: string) {
	const { records, rules } = (await readJson(path)) as ReturnType<
		typeof discoveryRecords
	>;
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

	const client = algoliasearch('WNATE69PVR', key);
	const indexName = 'prod_NAME';
	// Leave manually curated rules alone, including when a family is restored.
	const stale = new Set<string>();
	await client.browseRules({
		indexName,
		aggregator: ({ hits }) => {
			for (const { objectID } of hits) {
				if (objectID.startsWith(retirementRulePrefix)) {
					stale.add(objectID);
				}
			}
		},
	});
	if (rules.length) {
		const { taskID } = await client.saveRules({
			indexName,
			rules,
			forwardToReplicas: true,
		});
		await client.waitForTask({ indexName, taskID });
		for (const { objectID } of rules) {
			stale.delete(objectID);
		}
	}
	// replaceAllObjects copies the rules to its temporary index. Install the
	// new names before delisting fonts, then prune obsolete rules after the swap.
	await client.replaceAllObjects({ indexName, objects: records });
	for (const objectID of stale) {
		const { taskID } = await client.deleteRule({
			indexName,
			objectID,
			forwardToReplicas: true,
		});
		await client.waitForTask({ indexName, taskID });
	}
	return records.length;
}
