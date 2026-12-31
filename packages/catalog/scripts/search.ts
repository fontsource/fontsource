import { writeFile } from 'node:fs/promises';

import { logger } from '@fontsource-utils/telemetry/logger';

import { publishSearch } from '../src/algolia.ts';
import { buildCatalog } from '../src/build.ts';
import { measurements } from '../src/pairings/measure.ts';
import { languageCounts } from '../src/search.ts';

const [operation, input, output, specimens] = process.argv.slice(2);
if (operation === 'publish') {
	const key = process.env.ALGOLIA_ADMIN_KEY;
	if (!input || !key || output) {
		throw new Error('Specify records and ALGOLIA_ADMIN_KEY');
	}
	logger.info('Indexed families', {
		operation: 'registry.search',
		families: await publishSearch(input, key),
	});
} else if (operation === 'preview' && input && !output) {
	const records = await buildCatalog(input);
	console.log(JSON.stringify(records));
} else if (operation === 'stage' && input && output && specimens) {
	const metrics = await measurements(process.env.PAIRING_METRICS);
	const records = await buildCatalog(input, {
		specimens,
		measure: metrics.measure,
	});
	await metrics.save();
	await writeFile(output, JSON.stringify(records));
	await writeFile(
		`${output}.languages.json`,
		JSON.stringify(languageCounts(records)),
	);
} else {
	throw new Error(
		'Expected preview <metadata>, stage <metadata> <records> <specimens> or publish <records>',
	);
}
