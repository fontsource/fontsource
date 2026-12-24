import { join } from 'node:path';

import { packageName } from '@fontsource-utils/packager';
import { exists, readJson } from '@fontsource-utils/packager/storage';

import { loadBaseline } from './baseline.ts';
import type { Release } from './tarball.ts';

// Review and confirmation run after archive verification. Resolve removals from
// the actual checkout, never from a path supplied by a release artifact.
const base = await loadBaseline(process.cwd(), { index: 'required' });
const confirmed = process.argv[3];
const release = (await readJson(process.argv[2])) as Release;
if (base.fingerprint !== release.baseline) {
	throw new Error('Package baseline changed');
}
for (const row of release.scopes) {
	if (row.status !== 'ready') {
		continue;
	}
	const name = packageName(row.id, row.kind === 'variable');
	if (base.exclude.has(name)) {
		throw new Error(`Excluded package ${name}`);
	}
	// A failed sibling keeps its old directory, including every legacy binary.
	if (
		confirmed &&
		!(await exists(join(confirmed, row.destination, 'package.json')))
	) {
		continue;
	}
	const existing = base.packages.get(name);
	if (existing) {
		console.log(existing.path);
	}
}
