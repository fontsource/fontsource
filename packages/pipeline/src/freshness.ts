import { RevisionSchema } from '@fontsource-utils/formats/registry';
import {
	changedPaths,
	fetchMain,
	fetchRevision,
	getGitRevision,
} from '@fontsource-utils/git';

import { snapshotChanged } from './plan.ts';

export type Freshness =
	{ status: 'current' } | { status: 'superseded'; reason: string };

const current = { status: 'current' } as const;

export function superseded(reason: string): Freshness {
	return { status: 'superseded', reason };
}

const index = 'metadata/published.json';
const sources = 'sources';

// Push-only runs can refresh discovery before a community sync has caught up.
export function sourcesCurrent(
	repository: string,
	upstream: string,
	pinned: string,
) {
	fetchRevision(repository, upstream);
	return !changedPaths(repository, upstream, pinned, [sources]).length;
}

// Discovery projects confirmed packages. Source changes are input to the next
// sync, not a reason to abandon an already verified projection.
export function discoveryStatus(
	repository: string,
	pinned: string,
	latest: string,
): Freshness {
	return changedPaths(repository, pinned, latest, [index]).length
		? superseded('Confirmed package versions changed')
		: current;
}

// These changes wake a new catalog run (font-files/notify-catalog.yml).
// Never silently skip changes for which no replacement run is expected.
export function releaseStatus(
	repository: string,
	pinned: string,
	latest: string,
): Freshness {
	if (
		changedPaths(repository, pinned, latest, [
			index,
			sources,
			'font-publish.json',
		]).length
	) {
		return superseded(
			'Font sources, publication policy or confirmed versions changed',
		);
	}
	// These files don't trigger another release. Unexpected changes need review.
	if (
		changedPaths(repository, pinned, latest, [
			'fonts',
			'metadata/artifacts',
			'metadata/fontsource.json',
			'FONTLIST.json',
		]).length
	) {
		throw new Error('Package files changed outside a confirmed publication');
	}
	return current;
}

export function revisionStatus(expected: string, live: string): Freshness {
	return expected === live ? current : superseded('A newer registry is live');
}

// The publisher runs current tooling, which can be ahead of the live catalog.
// Only defer for inputs that already trigger a replacement snapshot.
export function checkSnapshotInputs(
	tooling: string,
	revision: string,
): Freshness {
	fetchRevision(tooling, revision);
	return snapshotChanged(tooling, revision, getGitRevision(tooling))
		? superseded('Tooling inputs changed; waiting for the next catalog build')
		: current;
}

// Check both gaps: from catalog selection to dispatch, and from dispatch to
// execution. Never substitute a newer checkout into a sealed release.
export function checkReleaseInputs(
	repository: string,
	files: string,
): Freshness {
	const pinned = RevisionSchema.parse(files);
	const checkout = getGitRevision(repository);
	fetchRevision(repository, pinned);
	const dispatched = releaseStatus(repository, pinned, checkout);
	if (dispatched.status === 'superseded') {
		return dispatched;
	}
	return releaseStatus(repository, checkout, fetchMain(repository));
}
