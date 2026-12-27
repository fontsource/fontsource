import type { GitSnapshot } from '@fontsource-utils/providers/candidate';
import { readFontFiles } from '@fontsource-utils/providers/font-files';
import type { createLanguageMatcher } from '@fontsource-utils/providers/languages';

import { syncFamilies } from '../families/sync.ts';

export const generateFontFiles = (
	snapshot: GitSnapshot,
	root: string,
	previous: ReadonlySet<string>,
	matchLanguages: ReturnType<typeof createLanguageMatcher>,
	reserved: ReadonlySet<string>,
	onHold?: (message: string) => void,
): Promise<string[]> => {
	const families = readFontFiles(snapshot, matchLanguages).filter(
		(family) => !reserved.has(family.id),
	);

	return syncFamilies(root, 'fontsource', previous, families, onHold);
};
