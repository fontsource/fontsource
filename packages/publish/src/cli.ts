import { publishJob } from './publish.ts';
import { prepareRelease } from './release.ts';

export async function publish(args: string[]) {
	if (args.length === 1 && args[0] === '--dry-run') {
		await prepareRelease('../font-files', 'release');
		return;
	}
	if (args.length) {
		throw new Error('Usage: pnpm fonts:publish [--dry-run]');
	}
	await publishJob();
}

if (import.meta.main) {
	await publish(process.argv.slice(2));
}
