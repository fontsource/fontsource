import { withFontContext } from '@fontsource-utils/core';
import { compareStrings } from '@fontsource-utils/formats/content';
import type { GitSnapshot } from '@fontsource-utils/providers/candidate';
import { readGoogleIcons } from '@fontsource-utils/providers/google-icons';

import { acceptFamily, deprecateMissing } from '../families/sync.ts';

export const generateGoogleIcons = async (
	snapshot: GitSnapshot,
	root: string,
	previousFamilyIds: readonly string[],
): Promise<string[]> => {
	const families = readGoogleIcons(snapshot);

	const currentIds = new Set<string>();
	await withFontContext(async (ctx) => {
		for (const family of families) {
			await acceptFamily(root, 'google-icons', await family.inspect(ctx));
			currentIds.add(family.id);
		}
	});

	await deprecateMissing(root, 'google-icons', previousFamilyIds, currentIds);
	return [...new Set(previousFamilyIds).union(currentIds)].sort(compareStrings);
};
