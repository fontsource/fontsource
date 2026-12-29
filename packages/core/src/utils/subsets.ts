import type { FontCharacterSet } from '../types';

type Selection = Pick<FontCharacterSet, 'subset' | 'sliceIndex'>;

export const getSlicedSubsets = (selections: readonly Selection[]) =>
	new Set(
		selections
			.filter((face) => (face.sliceIndex ?? 0) > 0)
			.map((face) => face.subset),
	);

export interface CharacterSelection {
	characters: 'all' | readonly Selection[];
	includeRemainingCharacters?: boolean;
}

// Even empty slices displace the standalone face when computing extra coverage.
export function requestedSlices(config: CharacterSelection) {
	return config.includeRemainingCharacters && config.characters !== 'all'
		? getSlicedSubsets(config.characters)
		: undefined;
}

// Numbered slices replace only their own standalone subset in aggregate CSS.
export const isBundled = (
	face: Selection,
	slicedSubsets: ReadonlySet<string>,
) => (face.sliceIndex ?? 0) > 0 || !slicedSubsets.has(face.subset);
