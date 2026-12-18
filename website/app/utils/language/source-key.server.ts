import { createHash } from 'node:crypto';

// A registry refresh can precede or follow the website build. Never apply
// coverage derived from a different set of source files.
export function sourceKey(sources: readonly { sha256: string }[]) {
	return createHash('sha256')
		.update(
			sources
				.map(({ sha256 }) => sha256)
				.sort()
				.join(':'),
		)
		.digest('base64url');
}
