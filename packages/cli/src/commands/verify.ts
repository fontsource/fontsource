import { mkdtempDisposable, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { verifyPackages } from '@fontsource-utils/packager/replay';
import { exists } from '@fontsource-utils/packager/storage';

export async function verify(directory: string, build?: true | string) {
	const submission = await exists(join(directory, 'metadata.json'));
	const packages = await exists(join(directory, 'inventory'));
	if (submission === packages) {
		throw new Error(
			'Expected a source submission (metadata.json) or a package tree (inventory/)',
		);
	}
	if (packages) {
		if (build !== undefined) {
			throw new Error('Expected a source submission for --build');
		}
		return verifyPackages(directory);
	}
	const { buildSubmission, verifySubmission } = await import(
		'@fontsource-utils/packager/submission'
	);
	if (build === undefined) {
		return verifySubmission(directory);
	}

	const { checkDirectory } = await import(
		'@fontsource-utils/registry/font-check'
	);
	await using staging = await mkdtempDisposable(
		join(tmpdir(), 'fontsource-check-'),
	);
	const preview = build === true ? join(staging.path, 'preview') : build;
	await checkDirectory(directory);
	const result = await buildSubmission(directory, preview);
	try {
		await checkDirectory(preview);
		await verifyPackages(preview);
	} catch (error) {
		await rm(preview, { recursive: true, force: true });
		throw error;
	}
	return result;
}
