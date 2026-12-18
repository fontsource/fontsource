import { useMemo } from 'react';

import {
	type CharacterCoverage,
	findUnmappedCharacters,
	getCharacterCoverage,
} from '@/utils/registry';

export function useMissingCharacters(
	text: string,
	coverage?: CharacterCoverage,
) {
	const points = useMemo(
		() => coverage && getCharacterCoverage(coverage),
		[coverage],
	);
	return useMemo(
		() => (points ? findUnmappedCharacters(text, points) : []),
		[text, points],
	);
}
