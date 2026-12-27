import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

import type { SubsetDefinition } from '@fontsource-utils/formats/family';
import type { GitSnapshot } from '@fontsource-utils/providers/candidate';
import { readNam } from '@fontsource-utils/providers/nam';

import { compareStrings, writeJson } from '../shared.ts';

export const generateNam = async (
	snapshot: GitSnapshot,
	root: string,
	supplemental?: ReadonlyMap<string, SubsetDefinition>,
): Promise<string[]> => {
	const definitions = readNam(snapshot, supplemental);
	const subsetDirectory = join(root, 'subsets');
	const ids = [...definitions.keys()].sort(compareStrings);
	for (const id of ids) {
		await writeJson(join(subsetDirectory, `${id}.json`), definitions.get(id));
	}

	for (const filename of await readdir(subsetDirectory)) {
		if (filename.endsWith('.json') && !definitions.has(filename.slice(0, -5))) {
			await rm(join(subsetDirectory, filename));
		}
	}
	return ids;
};
