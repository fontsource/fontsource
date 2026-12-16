import { join } from 'node:path';

import { exists } from '@fontsource-utils/packager/storage';

export async function verify(directory: string) {
	const submission = await exists(join(directory, 'metadata.json'));
	const packages = await exists(join(directory, 'inventory'));
	if (submission === packages) {
		throw new Error(
			'Expected a source submission (metadata.json) or a package tree (inventory/)',
		);
	}
	if (packages) {
		const { verifyPackages } = await import(
			'@fontsource-utils/packager/replay'
		);
		return verifyPackages(directory);
	}
	const { verifySubmission } = await import(
		'@fontsource-utils/packager/submission'
	);
	return verifySubmission(directory);
}
