import type { Command } from 'commander';

export function searchCommands(search: Command) {
	search.description('Prepare and publish search records');

	search
		.command('build <metadata>')
		.description('Print verified search records as JSON')
		.action(async (metadata: string) => {
			const { searchRecords } = await import(
				'@fontsource-utils/registry/search'
			);
			console.log(JSON.stringify(await searchRecords(metadata)));
		});

	search
		.command('publish <records>')
		.description('Replace the live search index with verified records')
		.action(async (records: string) => {
			const key = process.env.ALGOLIA_ADMIN_KEY;
			if (!key) {
				throw new Error('ALGOLIA_ADMIN_KEY is required');
			}
			const { publishSearch } = await import(
				'@fontsource-utils/registry/search'
			);
			const count = await publishSearch(records, key);
			console.log(`Indexed ${count} families`);
		});
}
