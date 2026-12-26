import { withFontContext } from '@fontsource-utils/core';
import { compareStrings } from '@fontsource-utils/formats/content';
import type { GitSnapshot } from '@fontsource-utils/providers/candidate';
import { readFontFiles } from '@fontsource-utils/providers/font-files';
import type { createLanguageMatcher } from '@fontsource-utils/providers/languages';

import { acceptFamily, deprecateMissing } from '../families/sync.ts';

export const generateFontFiles = async (
	snapshot: GitSnapshot,
	root: string,
	previousFamilyIds: readonly string[],
	matchLanguages: ReturnType<typeof createLanguageMatcher>,
	googleFamilyIds: readonly string[],
	onHold?: (message: string) => void,
): Promise<string[]> => {
	const googleIds = new Set(googleFamilyIds);
	const families = readFontFiles(snapshot, matchLanguages).filter(
		(family) => !googleIds.has(family.id),
	);
	const previous = previousFamilyIds.filter((id) => !googleIds.has(id));
	const currentIds = new Set<string>();
	await withFontContext(async (ctx) => {
		for (const family of families) {
			const candidate = await family.inspect(ctx);
			await acceptFamily(root, 'fontsource', candidate, { onHold });
			currentIds.add(family.id);
		}
	});

	await deprecateMissing(root, 'fontsource', previous, currentIds);
	return [...new Set(previous).union(currentIds)].sort(compareStrings);
};
