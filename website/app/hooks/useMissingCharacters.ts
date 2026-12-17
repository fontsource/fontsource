import { useMemo } from 'react';

import {
	type CharacterCoverage,
	createRegistryCodepointMatcher,
	findUnmappedCharacters,
} from '@/utils/registry';

export function useMissingCharacters(
	text: string,
	coverage?: CharacterCoverage,
) {
	const supports = useMemo(
		() => coverage && createRegistryCodepointMatcher(coverage),
		[coverage],
	);
	return useMemo(
		() => findUnmappedCharacters(text, coverage, supports),
		[text, coverage, supports],
	);
}
