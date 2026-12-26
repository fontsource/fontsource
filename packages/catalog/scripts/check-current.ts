import { appendFile } from 'node:fs/promises';
import { join } from 'node:path';

import { upstreamsSchema } from '@fontsource-utils/formats/family';
import { fetchMain, getGitRevision } from '@fontsource-utils/git';
import {
	discoveryStatus,
	type Freshness,
	sourcesCurrent,
	superseded,
} from '@fontsource-utils/pipeline/freshness';
import { catalogChanged, readPlan } from '@fontsource-utils/pipeline/plan';
import { liveRevision } from '@fontsource-utils/registry/catalog';
import {
	readJson,
	registryData,
	repositoryRoot,
} from '@fontsource-utils/registry/data';

const { CATALOG_PLAN, GITHUB_OUTPUT, GITHUB_RUN_ATTEMPT } = process.env;
const phase = process.argv[2];
if (!GITHUB_OUTPUT || (phase !== 'promote' && phase !== 'refresh')) {
	throw new Error('Expected promote or refresh in the catalog job');
}
const plan = readPlan(CATALOG_PLAN, getGitRevision(repositoryRoot));
const files = join(repositoryRoot, 'font-files');
if (getGitRevision(files) !== plan.files) {
	throw new Error('Wrong font-files checkout');
}

async function check(output: string): Promise<Freshness> {
	if (
		phase === 'promote' &&
		Number(GITHUB_RUN_ATTEMPT) > 1 &&
		catalogChanged(repositoryRoot, plan.code, fetchMain(repositoryRoot))
	) {
		return superseded('Catalog inputs changed since the original attempt');
	}
	if (phase === 'refresh') {
		// Only a synced source tree can wake publication. Do the remote reads
		// before the final index check, not between that check and KV selection.
		const { fontFiles } = upstreamsSchema.parse(
			await readJson(join(registryData, 'upstreams.json')),
		);
		if (sourcesCurrent(files, fontFiles.revision, plan.files)) {
			await appendFile(output, 'notify=true\n');
		}
		if ((await liveRevision()) !== plan.revision) {
			throw new Error('The live registry changed; replan the catalog update');
		}
	}
	return discoveryStatus(files, plan.files, fetchMain(files));
}

const result = await check(GITHUB_OUTPUT);
if (result.status === 'superseded') {
	console.log('Skipping superseded catalog:', result.reason);
} else {
	await appendFile(GITHUB_OUTPUT, 'current=true\n');
}
