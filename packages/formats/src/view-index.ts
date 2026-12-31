import { sha256 } from './content.ts';

// Keep the five root catalogs directly readable. Split the thousands of nested
// paths so a family lookup never needs the whole archive manifest.
export const VIEW_BUCKETS = 32;
export function viewIndexKey(revision: string, path: string | number) {
	const bucket =
		typeof path === 'number'
			? path
			: Number.parseInt(sha256(path).slice(0, 2), 16) % VIEW_BUCKETS;
	return `snapshots/${revision}/view-index/${bucket}.json`;
}
