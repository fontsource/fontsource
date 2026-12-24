import { publishRelease } from './publish.ts';
import { prepareRelease } from './release.ts';
import { jobRelease } from './tarball.ts';

export async function publish(args: string[]) {
	if (args.length === 1 && args[0] === '--dry-run') {
		await prepareRelease(
			process.env.GITHUB_ACTIONS ? '.font-files' : '../font-files',
			'release',
		);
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
