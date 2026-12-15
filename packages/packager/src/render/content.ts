import { digest as sha256 } from './package.ts';

// A proposal, a text-only checkout and a packed archive must agree on content
// independently of version. Only a checkout substitutes digests for font bytes.
export function packageContentHash(
	files: Iterable<[string, string | Uint8Array]>,
	fonts: Record<string, { sha256: string }> = {},
) {
	const entries = new Map(
		Object.entries(fonts).map(([name, ref]) => [name, ref.sha256]),
	);
	for (const [name, bytes] of files) {
		if (name === 'package.json') {
			const {
				version: _version,
				publishHash: _hash,
				...pkg
			} = JSON.parse(Buffer.from(bytes).toString());
			entries.set(name, sha256(JSON.stringify(pkg)));
		} else {
			entries.set(name, sha256(bytes));
		}
	}
	return sha256(
		JSON.stringify(
			[...entries].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
		),
	);
}
