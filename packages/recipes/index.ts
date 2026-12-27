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
	type Recipe,
	type ReleaseLock,
	type ReleaseOptions,
	type ReleasePin,
	readRecipe,
	writeLock,
} from './src/recipe.ts';

export { discoverUnchanged } from './src/discovery.ts';
export { ScanError } from './src/github.ts';

type CheckFamily = (directory: string) => void | Promise<void>;

type Target = Awaited<ReturnType<typeof resolveRelease>>;

async function resolvePin(recipe: Recipe, pin: ReleasePin, token?: string) {
	const info = await releaseInfo(recipe.repository, pin.tag, token);
	return resolveRelease(recipe, pin, info, token);
}

export async function stageRelease(
	root: string,
	key: string,
	options: ReleaseOptions,
	checkFamily: CheckFamily,
) {
	const input = await readRecipe(root, key, options);
	const { recipe, lock, pinned, plan } = input;
	if (lock && !plan.active.length) {
		return { lock, unchanged: true };
	}
	const info = await releaseInfo(recipe.repository, pinned, options.token);
	const target = await resolveRelease(recipe, lock, info, options.token);
	if (lock && target.release.tag !== lock.tag) {
		// A newer release must not hide a moved tag or replaced asset.
		await resolvePin(recipe, lock, options.token);
	}
	if (options.update) {
		for (const pin of plan.resuming) {
			await resolvePin(recipe, pin, options.token);
		}
	}
	return stage(root, key, input, target, checkFamily, options);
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
	if (!input.plan.active.length) {
		return;
	}
	const accepted = lock;
	async function check(target: Target, update: boolean) {
		const result = await stage(root, key, input, target, checkFamily, {
			token,
			update,
		});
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
	const target = await resolveRelease(recipe, lock, pinned, token);
	await check(target, false);
	const latest = await releaseInfo(recipe.repository, undefined, token);
	if (isDeepStrictEqual(latest, pinned)) {
		return input.plan.resuming.length ? check(target, true) : undefined;
	}
	return check(await resolveRelease(recipe, lock, latest, token), true);
}

async function stage(
	root: string,
	key: string,
	{ recipe, lock, plan }: Awaited<ReturnType<typeof readRecipe>>,
	target: Target,
	checkFamily: CheckFamily,
	{ token, update }: ReleaseOptions,
) {
	const sources: AcceptedFamily[] = [];
	for (const id of plan.active) {
		const pin = plan.accepted.get(id);
		const family = await readFamily(
			join(root, 'sources', id),
			recipe,
			pin?.revision ?? target.release.revision,
		);
		if (pin && !isDeepStrictEqual(pin.originals[id], family.originals)) {
			throw new Error(
				`Accepted originals differ from the lock for ${id}; review the family selection and files`,
			);
		}
		sources.push(family);
	}
	const { release } = target;
	if (
		update &&
		!plan.resuming.length &&
		release.revision === lock?.revision &&
		release.sha256 === lock.sha256
	) {
		return { lock, unchanged: true };
	}
	const directory = await mkdtemp(join(tmpdir(), 'fontsource-update-'));
	const families: { id: string; changed: string[] }[] = [];
	const originals: ReleaseLock['originals'] = {};

	async function stageGroup(
		{ release, bytes }: Target,
		group: AcceptedFamily[],
	) {
		if (!group.length) {
			return;
		}
		const selected = new Set(
			group.flatMap((family) =>
				Object.keys(family.originals).map((path) => posix.basename(path)),
			),
		);
		const bundle = unpack(bytes, recipe.license, selected);
		const url = noticeUrl(recipe, release.revision);
		await verifyNotice(url, bundle.notice);
		for (const family of group) {
			const { id } = family;
			const destination = join(directory, 'sources', id);
			const { changed, checksums } = await stageFamily(
				family,
				destination,
				bundle,
				release.revision,
				url,
			);
			await checkFamily(destination);
			originals[id] = checksums;
			families.push({ id, changed });
		}
	}

	try {
		if (lock && !update) {
			await stageGroup(
				target,
				sources.filter(({ id }) => Object.hasOwn(lock.originals, id)),
			);
			for (const pin of plan.resuming) {
				const previous = await resolvePin(recipe, pin, token);
				await stageGroup(
					previous,
					sources.filter(({ id }) => Object.hasOwn(pin.originals, id)),
				);
			}
		} else {
			await stageGroup(target, sources);
		}
		const candidate =
			lock && !update
				? lock
				: {
						...release,
						originals,
						...(plan.retained.length && { retained: plan.retained }),
					};
		await writeLock(directory, key, candidate);
		return { lock: candidate, directory, families };
	} catch (error) {
		await rm(directory, { recursive: true, force: true });
		throw error;
	}
}
