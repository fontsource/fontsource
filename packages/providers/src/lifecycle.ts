import type { FamilyProvider } from '@fontsource-utils/formats/family';

export type Ownership = Record<FamilyProvider, ReadonlySet<string>>;

type Sync =
	| {
			type: 'full';
			google: ReadonlySet<string>;
			heldMigrations: readonly string[];
	  }
	| { type: 'community' };

// Absence is evidence of withdrawal only after a full Google snapshot.
// A rejected takeover reserves its ID without displacing the existing family.
export function planOwnership(previous: Ownership, sync: Sync) {
	const google = sync.type === 'full' ? sync.google : previous.google;
	const held = new Set(sync.type === 'full' ? sync.heldMigrations : []);
	const promoted = previous.fontsource.intersection(google);
	const withdrawn = previous.google.difference(google);
	const reserved = google.union(held).union(withdrawn);
	return {
		promoted,
		withdrawn,
		reserved,
		community: previous.fontsource.difference(reserved),
	};
}
