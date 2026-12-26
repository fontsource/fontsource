import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { unpack } from './src/archive.ts';
import { type AcceptedFamily, readFamily, stageFamily } from './src/family.ts';
import { noticeUrl, resolveRelease, verifyNotice } from './src/github.ts';
import {
	type ReleaseLock,
	type ReleaseOptions,
	readRecipe,
	writeLock,
} from './src/recipe.ts';

// Private entry point for font-files. Only its reviewed checkout supplies the
// sanitizer, never the upstream repository or downloaded archive.
export async function stageRelease(
	root: string,
	key: string,
	options: ReleaseOptions,
	checkFamily: (directory: string) => void | Promise<void>,
) {
	const { recipe, lock, pinned } = await readRecipe(root, key, options);
	const { release, bytes } = await resolveRelease(recipe, lock, pinned);
	const accepted = lock?.revision ?? release.revision;
	const originals: ReleaseLock['originals'] = {};
	const selected = new Set<string>();
	const sources: AcceptedFamily[] = [];
	for (const id of recipe.families) {
		const source = join(root, 'sources', id);
		const family = await readFamily(source, recipe, accepted);
		sources.push(family);
		originals[id] = family.originals;
		for (const path of Object.keys(family.originals)) {
			selected.add(posix.basename(path));
		}
	}
	if (lock && !isDeepStrictEqual(lock.originals, originals)) {
		throw new Error(
			'Accepted originals differ from the lock; review the family selection and files',
		);
	}
	if (lock && release.tag !== lock.tag) {
		// A new release must not hide a moved tag or replaced asset on the old one.
		await resolveRelease(recipe, lock, lock.tag);
	}
	// A reissued tag with identical inputs needs no review directory.
	if (
		options.update &&
		release.revision === lock?.revision &&
		release.sha256 === lock.sha256
	) {
		return { lock, unchanged: true };
	}
	const bundle = unpack(bytes, recipe.license, selected);
	const { revision } = release;
	const url = noticeUrl(recipe, revision);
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
		const candidate = { ...release, originals };
		await writeLock(directory, key, candidate);
		return { lock: candidate, directory, families };
	} catch (error) {
		await rm(directory, { recursive: true, force: true });
		throw error;
	}
}
