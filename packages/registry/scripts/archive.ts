import { appendFile } from 'node:fs/promises';

import { getGitRevision } from '@fontsource-utils/git';
import { readPlan } from '@fontsource-utils/pipeline/plan';
import { logger } from '@fontsource-utils/telemetry/logger';

import { archiveRegistry } from '../src/archive.ts';
import { repositoryRoot } from '../src/data.ts';
import { uploads } from '../src/r2.ts';

const [operation, directory] = process.argv.slice(2);
if (operation !== 'stage' && !(operation === 'promote' && directory)) {
	throw new Error('Specify stage or promote <shard-directory>');
}
const { base, full, code, revision } = readPlan(
	process.env.CATALOG_PLAN,
	getGitRevision(repositoryRoot),
);
if (code !== revision) {
	throw new Error('No registry snapshot to archive');
}
const plan = await archiveRegistry({
	base,
	full,
	promote: operation === 'promote' ? directory : undefined,
});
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
	).catch(() =>
		logger.warn('Could not write job summary', {
			operation: 'registry.archive',
		}),
	);
}
if (plan?.matrix.include.length && process.env.GITHUB_OUTPUT) {
	await appendFile(
		process.env.GITHUB_OUTPUT,
		`matrix=${JSON.stringify(plan.matrix)}\n`,
	);
}
