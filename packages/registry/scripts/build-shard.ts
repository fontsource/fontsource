import { appendFile } from 'node:fs/promises';
import { join } from 'node:path';

import { IdSchema } from '@fontsource-utils/formats/views';
import { getGitRevision } from '@fontsource-utils/git';
import { readPlan } from '@fontsource-utils/pipeline/plan';
import { logger } from '@fontsource-utils/telemetry/logger';
import { z } from 'zod';

import { liveRevision } from '../src/artifact-catalog.ts';
import { fileStats } from '../src/artifacts/storage.ts';
import { buildArtifacts, buildStats } from '../src/build-artifacts.ts';
import { repositoryRoot } from '../src/data.ts';
import { uploads } from '../src/r2.ts';

const plan = readPlan(process.env.CATALOG_PLAN, getGitRevision(repositoryRoot));
const { shard, fonts } = z
	.object({
		shard: z.number().int().positive(),
		fonts: z.array(IdSchema).min(1),
	})
	.parse(JSON.parse(process.env.SHARD ?? 'null'));
const [directory] = process.argv.slice(2);
if (!directory || plan.revision !== plan.code) {
	throw new Error('Expected a staged catalog and shard directory');
}
if (
	Number(process.env.GITHUB_RUN_ATTEMPT) > 1 &&
	(await liveRevision()) !== plan.base
) {
	throw new Error('The live registry changed; replan the catalog update');
}
const stage = join(directory, `shard-${shard}.json`);
const stats = buildStats();
try {
	await buildArtifacts(
		fonts,
		{
			revision: plan.revision,
			stage,
			base: plan.full ? undefined : plan.base,
		},
		stats,
	);
} finally {
	const summary = process.env.GITHUB_STEP_SUMMARY;
	if (summary) {
		await appendFile(
			summary,
			`### Shard ${shard}
Compiled: ${stats.compiled} · Reused: ${stats.reused} · Already complete: ${stats.complete} · Failed families: ${stats.failed}

Generated: ${fileStats.generated} · Reused files: ${fileStats.reused} · Distinct file keys within packages: ${fileStats.unique}
Skipped ${fileStats.skipped} file writes (${fileStats.savedBytes} bytes)
Uploaded ${uploads.objects} objects (${uploads.bytes} bytes) · PUT attempts before SDK retries: ${uploads.attempts}
`,
		).catch(() =>
			logger.warn('Could not write job summary', {
				operation: 'registry.build-shard',
			}),
		);
	}
}
