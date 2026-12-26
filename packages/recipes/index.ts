import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { unpack } from './src/archive.ts';
import { readFamily, stageFamily } from './src/family.ts';
import { noticeUrl, resolveRelease, verifyNotice } from './src/github.ts';
import { type ReleaseLock, readRecipe, writeLock } from './src/recipe.ts';

// Private entry point for font-files. Only its reviewed checkout supplies the
// sanitizer, never the upstream repository or downloaded archive.
export async function stageRelease(
	root: string,
	key: string,
	{ tag }: { tag?: string },
	checkFamily: (directory: string) => void | Promise<void>,
) {
	const { recipe, lock: previous, pinned } = await readRecipe(root, key, tag);
	const { lock, bytes } = await resolveRelease(recipe, previous, pinned);
	const accepted = previous?.revision ?? lock.revision;
	const originals: ReleaseLock['originals'] = {};
	const sources: Awaited<ReturnType<typeof readFamily>>[] = [];
	for (const id of recipe.families) {
		const family = await readFamily(
			join(root, 'sources', id),
			recipe,
			accepted,
		);
		originals[id] = family.originals;
		sources.push(family);
	}
	if (previous && !isDeepStrictEqual(previous.originals, originals)) {
		throw new Error(
			'Accepted originals differ from the lock; review the family selection and files',
		);
	}
	const selected = new Set(
		sources.flatMap(({ originals }) =>
			Object.keys(originals).map((path) => posix.basename(path)),
		),
	);
	const bundle = unpack(bytes, recipe.license, selected);
	const { repository, revision } = lock;
	const url = noticeUrl(repository, revision, recipe.license);
	await verifyNotice(url, bundle.licenseText);
	const directory = await mkdtemp(join(tmpdir(), 'fontsource-update-'));
	try {
		for (const family of sources) {
			const { id } = family;
			const destination = join(directory, 'sources', id);
			await stageFamily(family, destination, bundle);
			await checkFamily(destination);
		}
		const candidate = { ...lock, originals };
		await writeLock(directory, key, candidate);
		return { lock: candidate, directory };
	} catch (error) {
		await rm(directory, { recursive: true, force: true });
		throw error;
	}
}
