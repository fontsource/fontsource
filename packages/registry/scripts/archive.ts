import { appendFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

import { archiveRegistry } from '../src/archive.ts';
import { uploads } from '../src/r2.ts';

const { values } = parseArgs({
	options: {
		base: { type: 'string' },
		full: { type: 'boolean' },
		stage: { type: 'boolean' },
		promote: { type: 'string' },
	},
});
if (!values.base) {
	throw new Error('Specify --base <revision>');
}
const plan = await archiveRegistry({ ...values, base: values.base });
if (plan && process.env.GITHUB_STEP_SUMMARY) {
	const { eligible, objects, previews, matrix } = plan;
	const { include } = matrix;
	const selected = include.reduce((sum, shard) => sum + shard.fonts.length, 0);
	await appendFile(
		process.env.GITHUB_STEP_SUMMARY,
		`### Catalog plan

| Eligible families | Selected | Unchanged | Build shards |
| ---: | ---: | ---: | ---: |
| ${eligible} | ${selected} | ${eligible - selected} | ${include.length} |

${objects} archive objects processed · ${previews} previews checked

**Archive uploads:** ${uploads.objects} objects · ${uploads.bytes.toLocaleString('en-US')} bytes
`,
	).catch(console.warn);
}
if (plan?.matrix.include.length && process.env.GITHUB_OUTPUT) {
	await appendFile(
		process.env.GITHUB_OUTPUT,
		`matrix=${JSON.stringify(plan.matrix)}\n`,
	);
}
