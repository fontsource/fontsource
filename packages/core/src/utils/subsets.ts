import type { FontCharacterSet } from '../types';

type Selection = Pick<FontCharacterSet, 'subset' | 'sliceIndex'>;

export const getSlicedSubsets = (selections: readonly Selection[]) =>
	new Set(
		selections
			.filter((face) => (face.sliceIndex ?? 0) > 0)
			.map((face) => face.subset),
	);

// Numbered slices replace only their own standalone subset in aggregate CSS.
export const isBundled = (
	face: Selection,
	slicedSubsets: ReadonlySet<string>,
) => (face.sliceIndex ?? 0) > 0 || !slicedSubsets.has(face.subset);
