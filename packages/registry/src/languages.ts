import { UnicodeSet } from '@ayuhito/unicode-set';
import * as css from '@ayuhito/unicode-set/css';

import { compareStrings } from './content.ts';
import type { LanguageCatalog } from './families/schema.ts';

export const createLanguageMatcher = (catalog: LanguageCatalog) => {
	const requirements = new Map<string, UnicodeSet>();
	for (const id of Object.keys(catalog).sort(compareStrings)) {
		const required = catalog[id].requiredCodepoints;
		if (required) {
			requirements.set(id, new UnicodeSet(required));
		}
	}
	const cache = new Map<string, Set<string>>();
	return (
		sources: readonly { inspection: { unicodeRange: string } }[],
	): string[] => {
		let familyLanguages: Set<string> | undefined;
		const ranges = new Set(
			sources.map(({ inspection }) => inspection.unicodeRange),
		);
		for (const unicodeRange of ranges) {
			let faceLanguages = cache.get(unicodeRange);
			if (!faceLanguages) {
				const covered = css.parse(unicodeRange);
				faceLanguages = new Set();
				for (const [id, required] of requirements) {
					if (covered.isSupersetOf(required)) {
						faceLanguages.add(id);
					}
				}
				cache.set(unicodeRange, faceLanguages);
			}

			familyLanguages = familyLanguages
				? familyLanguages.intersection(faceLanguages)
				: faceLanguages;
		}
		return [...(familyLanguages ?? [])];
	};
};
