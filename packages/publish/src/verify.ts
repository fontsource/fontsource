import { join } from 'node:path';

import { reviewPackage } from '@fontsource-utils/packager/replay';

import { checkProviderPath, loadBaseline } from './baseline.ts';

// Verify the committed files in place. Mixed checkouts still use the legacy
// verifier for flat packages.
export async function verifyCheckout(repository: string) {
	const base = await loadBaseline(repository);
	for (const [id, versions] of Object.entries(base.published)) {
		for (const kind of ['static', 'variable'] as const) {
			const version = versions[kind];
			if (!version || Number.parseInt(version, 10) < 6) {
				continue;
			}
			const pkg = base.stampedPackage(id, kind);
			if (!pkg) {
				throw new Error(`Unconfirmed package ${id}/${kind}`);
			}
			const review = await reviewPackage(
				join(repository, pkg.path),
				join(repository, 'metadata/artifacts', kind, `${id}.json`),
				id,
				kind,
			);
			if (!review) {
				throw new Error(`Missing package ${id}/${kind}`);
			}
			checkProviderPath(pkg.path, id, kind, review.metadata.provider);
		}
	}
}

if (import.meta.main) {
	await verifyCheckout(process.cwd());
}
