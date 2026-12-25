import { join } from 'node:path';

import { verifyPackageText } from '@fontsource-utils/packager/replay';

import { checkProviderPath, loadBaseline } from './baseline.ts';

// Verify the committed files in place. Mixed checkouts still use the legacy
// verifier for flat packages.
export async function verifyCheckout(repository: string) {
	const base = await loadBaseline(repository);
	for (const { id, kind, destination } of base.editions.values()) {
		const metadata = await verifyPackageText(
			join(repository, destination),
			join(repository, 'metadata/artifacts', kind, `${id}.json`),
			id,
			kind,
		);
		if (!metadata) {
			throw new Error(`Missing package ${id}/${kind}`);
		}
		checkProviderPath(destination, id, kind, metadata.provider);
	}
}

if (import.meta.main) {
	await verifyCheckout(process.cwd());
}
