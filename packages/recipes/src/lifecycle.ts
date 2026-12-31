import type { readCommunityUpdates } from '@fontsource-utils/registry/data';

import type { ReleaseLock, ReleasePin } from './recipe.ts';

// The reporting caller copies exactly the families in the top-level originals.
// Keep inactive siblings on their own accepted pins until they rejoin.
export function planRelease(
	ids: string[],
	lock: ReleaseLock | undefined,
	updates: Awaited<ReturnType<typeof readCommunityUpdates>> | undefined,
) {
	const paused = new Set(updates?.paused);
	const accepted = new Map<string, ReleasePin>();
	const retained: ReleasePin[] = [];
	const resuming = new Set<ReleasePin>();
	if (lock) {
		const { retained: older = [], ...current } = lock;
		for (const pin of [current, ...older]) {
			if (
				pin.repository !== current.repository ||
				(pin.tag !== current.tag &&
					Date.parse(pin.published) >= Date.parse(current.published))
			) {
				throw new Error(
					'Retained release must belong to the same repository and not supersede the current pin',
				);
			}
			const inactive: ReleasePin['originals'] = {};
			for (const [id, files] of Object.entries(pin.originals)) {
				if (accepted.has(id) || !ids.includes(id)) {
					throw new Error('Invalid family selection in release lock');
				}
				accepted.set(id, pin);
				// A new submission may be missing, but a retained family must explicitly return.
				if (pin !== current && !updates?.active.has(id)) {
					paused.add(id);
				}
				if (paused.has(id)) {
					inactive[id] = files;
				} else if (pin !== current) {
					resuming.add(pin);
				}
			}
			if (Object.keys(inactive).length) {
				retained.push({ ...pin, originals: inactive });
			}
		}
		if (accepted.size !== ids.length) {
			throw new Error('Family selection differs from release lock');
		}
	}
	return {
		active: ids.filter((id) => !paused.has(id)),
		accepted,
		retained,
		resuming,
	};
}
