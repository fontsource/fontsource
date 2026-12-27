import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { unpack } from './src/archive.ts';
import { type AcceptedFamily, readFamily, stageFamily } from './src/family.ts';
import {
	noticeUrl,
	releaseInfo,
	resolveRelease,
	verifyNotice,
} from './src/github.ts';
import {
	type ReleaseLock,
	type ReleaseOptions,
	readRecipe,
	writeLock,
} from './src/recipe.ts';

export { discoverUnchanged } from './src/discovery.ts';
export { ScanError } from './src/github.ts';

type CheckFamily = (directory: string) => void | Promise<void>;

type ReleaseInfo = Awaited<ReturnType<typeof releaseInfo>>;

export async function stageRelease(
	root: string,
	key: string,
	options: ReleaseOptions,
	checkFamily: CheckFamily,
) {
	const input = await readRecipe(root, key, options);
	const { recipe, lock, pinned } = input;
	const info = await releaseInfo(recipe.repository, pinned, options.token);
	const target = await resolveRelease(recipe, lock, info, options.token);
	if (lock && target.release.tag !== lock.tag) {
		// A newer release must not hide a moved tag or replaced asset.
		const accepted = await releaseInfo(
			recipe.repository,
			lock.tag,
			options.token,
		);
		await resolveRelease(recipe, lock, accepted, options.token);
	}
	return stage(root, key, input, target, checkFamily, options.update);
}

// Rebuild the accepted pin even when an ordinary update would short-circuit.
// Reuse that verification only when latest describes the very same release.
export async function checkRelease(
	root: string,
	key: string,
	checkFamily: CheckFamily,
	token?: string,
	onUpdate?: (
		directory: string,
		accepted: ReleaseLock,
		proposed: ReleaseLock,
	) => Promise<void>,
) {
	const input = await readRecipe(root, key, {});
	const { recipe, lock } = input;
	if (!lock) {
		throw new Error('Missing accepted lock');
	}
	const accepted = lock;
	async function check(info: ReleaseInfo, update: boolean) {
		const target = await resolveRelease(recipe, lock, info, token);
		const result = await stage(root, key, input, target, checkFamily, update);
		if (result.directory) {
			try {
				if (update) {
					await onUpdate?.(result.directory, accepted, result.lock);
				}
				return result.lock.tag;
			} finally {
				await rm(result.directory, { recursive: true, force: true });
			}
		}
	}
	const pinned = await releaseInfo(recipe.repository, lock.tag, token);
	await check(pinned, false);
	const latest = await releaseInfo(recipe.repository, undefined, token);
	if (isDeepStrictEqual(latest, pinned)) {
		return;
	}
	return check(latest, true);
}

async function stage(
	root: string,
	key: string,
	{ recipe, lock }: Awaited<ReturnType<typeof readRecipe>>,
	{ release, bytes }: Awaited<ReturnType<typeof resolveRelease>>,
	checkFamily: CheckFamily,
	update = false,
) {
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
	// A reissued tag with identical inputs needs no review directory.
	if (
		update &&
		release.revision === lock?.revision &&
		release.sha256 === lock.sha256
	) {
		return { lock, unchanged: true };
	}
	const bundle = unpack(bytes, recipe.license, selected);
	const { revision } = release;
	const url = noticeUrl(recipe, revision);
	await verifyNotice(url, bundle.notice);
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
