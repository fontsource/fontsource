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
	options: { tag?: string; update?: boolean },
	checkFamily: (directory: string) => void | Promise<void>,
) {
	const {
		recipe,
		lock: previous,
		pinned,
	} = await readRecipe(root, key, options);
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
	if (previous && lock.tag !== previous.tag) {
		// A new release must not hide a moved tag or replaced asset on the old one.
		await resolveRelease(recipe, previous, previous.tag);
	}
	// A reissued tag with identical inputs needs no review directory.
	if (
		options.update &&
		lock.revision === previous?.revision &&
		lock.sha256 === previous.sha256
	) {
		return { lock: previous, unchanged: true };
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
		const families: { id: string; changed: string[] }[] = [];
		for (const family of sources) {
			const { id } = family;
			const destination = join(directory, 'sources', id);
			const { changed, checksums } = await stageFamily(
				family,
				destination,
				bundle,
				revision,
				url,
			);
			await checkFamily(destination);
			originals[id] = checksums;
			families.push({ id, changed });
		}
		const candidate = { ...lock, originals };
		await writeLock(directory, key, candidate);
		return { lock: candidate, directory, families };
	} catch (error) {
		await rm(directory, { recursive: true, force: true });
		throw error;
	}
}
