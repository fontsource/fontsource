import { writeFile } from 'node:fs/promises';

import { withFontContext } from '@fontsource-utils/core';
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
	const records = await withFontContext(async (context) => {
		const metrics = await measurements(context, process.env.PAIRING_METRICS);
		const rows = await buildCatalog(input, {
			specimens,
			measure: metrics.measure,
		});
		await metrics.save();
		return rows;
	});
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
