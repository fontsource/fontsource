import type { FontInspection } from '@fontsource-utils/core';

import type { LanguageCatalog } from './families/schema.ts';
import { compareStrings } from './shared.ts';

export type FontCoverage = FontInspection['unicodeRanges'];

export const createLanguageMatcher = (catalog: LanguageCatalog) => {
	const requirements = Object.entries(catalog).flatMap(([id, language]) =>
		language.requiredCodepoints
			? ([[id, language.requiredCodepoints]] as const)
			: [],
	);
	const cache = new Map<string, Set<string>>();
	// Reuse one byte per Unicode codepoint, even for faces covering nearly all of Unicode.
	const covered = new Uint8Array(0x110000);

	return (faces: readonly FontCoverage[]): string[] => {
		let familyLanguages: Set<string> | undefined;
		for (const coverage of faces) {
			const key = JSON.stringify(coverage);
			let faceLanguages = cache.get(key);
			if (!faceLanguages) {
				covered.fill(0);
				for (const range of coverage) {
					const [start, end] =
						typeof range === 'number' ? [range, range] : range;
					covered.fill(1, start, end + 1);
				}
				faceLanguages = new Set(
					requirements
						.filter(([, required]) => required.every((point) => covered[point]))
						.map(([id]) => id),
				);
				cache.set(key, faceLanguages);
			}

			familyLanguages = familyLanguages
				? familyLanguages.intersection(faceLanguages)
				: faceLanguages;
		}
		return [...(familyLanguages ?? [])].toSorted(compareStrings);
	};
};
