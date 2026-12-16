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
	console.log(JSON.stringify(await searchRecords(input)));
}
