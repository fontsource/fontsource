import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { stage } from '@fontsource-utils/packager/storage';

import { publishRelease } from './publish.ts';
import { prepareRelease } from './release.ts';
import { jobRelease } from './tarball.ts';

export async function publish(args: string[]) {
	if (args.length === 1 && args[0] === '--dry-run') {
		const temp = process.env.GITHUB_ACTIONS && process.env.RUNNER_TEMP;
		if (!temp) {
			await prepareRelease('../font-files', 'release');
			return;
		}
		const { replaced } = await stage(join(temp, 'review-text'), (review) =>
			prepareRelease('.font-files', 'release', { review }),
		);
		await writeFile(join(temp, 'replaced'), replaced);
		return;
	}
	if (args.length) {
		throw new Error('Usage: pnpm fonts:publish [--dry-run]');
	}
	const run = jobRelease();
	await publishRelease(run.release, run);
}

if (import.meta.main) {
	await publish(process.argv.slice(2));
}
