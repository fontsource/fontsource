import { execFileSync } from 'node:child_process';
import { mkdir, rename } from 'node:fs/promises';
import { dirname, join } from 'node:path';

// A sparse checkout only has descriptors on disk. Remove entire replaced
// packages from the index so obsolete files cannot survive a migration.
export async function stagePackages(
	repository: string,
	generated: string,
	replaced: string[],
	targets: string[],
) {
	function updateIndex(args: string[], paths: string[]) {
		if (!paths.length) {
			return;
		}
		execFileSync(
			'git',
			[
				'--literal-pathspecs',
				...args,
				'--sparse',
				'--pathspec-from-file=-',
				'--pathspec-file-nul',
			],
			{ cwd: repository, input: paths.join('\0') },
		);
	}

	updateIndex(['rm', '-qr'], replaced);
	for (const path of targets) {
		const dest = join(repository, path);
		await mkdir(dirname(dest), { recursive: true });
		await rename(join(generated, path), dest);
	}
	updateIndex(['add', '-f'], targets);
}
