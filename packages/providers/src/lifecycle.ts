import type { Family, FamilyProvider } from '@fontsource-utils/formats/family';

export type Ownership = Record<FamilyProvider, ReadonlySet<string>>;

type Sync =
	| {
			type: 'full';
			google: ReadonlySet<string>;
			heldMigrations: readonly string[];
	  }
	| { type: 'community'; heldMigrations?: readonly string[] };

function reservedIds(
	google: ReadonlySet<string>,
	heldMigrations?: readonly string[],
) {
	return google.union(new Set(heldMigrations));
}

// Community sync can restore a deprecated family. Automated updates, unlike
// a reviewed submission, must wait until the registry marks it active.
export function planCommunityUpdates(
	google: ReadonlySet<string>,
	community: ReadonlyMap<string, Family['status']>,
	heldMigrations?: readonly string[],
) {
	const paused = reservedIds(google, heldMigrations);
	const active = new Set<string>();
	for (const [id, status] of community) {
		if (status === 'active' && !paused.has(id)) {
			active.add(id);
		} else {
			paused.add(id);
		}
	}
	return { active, paused };
}

// Absence is evidence of withdrawal only after a full Google snapshot.
// A rejected takeover reserves its ID without displacing the existing family.
export function planOwnership(
	previous: Ownership,
	sync: Sync,
	retired: ReadonlySet<string> = new Set(),
) {
	if (
		sync.type === 'full' &&
		!sync.google.size &&
		!sync.heldMigrations.length
	) {
		throw new Error('No Google font families found');
	}
	// A retired family stays with its last provider, even on withdrawal or takeover.
	const google =
		sync.type === 'full'
			? sync.google
					.difference(retired)
					.union(previous.google.intersection(retired))
			: previous.google;
	const promoted = previous.fontsource.intersection(google);
	const withdrawn = previous.google.difference(google);
	const reserved = reservedIds(google, sync.heldMigrations).union(retired);
	return {
		promoted,
		withdrawn,
		reserved,
		community: previous.fontsource.union(withdrawn).difference(reserved),
	};
}

export function isGoogleSource({ provenance }: Family) {
	return (
		provenance.type === 'github' && provenance.repository === 'google/fonts'
	);
}
