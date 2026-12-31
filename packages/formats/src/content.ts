import { hash } from 'node:crypto';

import type { PackageMetadata } from './package-metadata.ts';
import type { PackageOutputManifest } from './package-output.ts';

export const compareStrings = (left: string, right: string): number =>
	left < right ? -1 : left > right ? 1 : 0;

export const sha256 = (value: string | Uint8Array): string =>
	hash('sha256', value);

// The descriptor pins this small view. Its digest also binds the exact ordered
// faces and CSS mappings without copying the full prepared artifact into npm.
export function packageView(
	metadata: PackageMetadata,
	manifest: PackageOutputManifest,
	artifact?: string,
) {
	const body = JSON.stringify({
		artifact,
		metadata,
		manifestHash: sha256(JSON.stringify(manifest)),
	});
	return { body, hash: sha256(body) };
}
