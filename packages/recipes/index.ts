import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import {
	type AcceptedFamily,
	readFamily,
	selectFonts,
	stageFamily,
} from './src/family.ts';
import {
	type ReleaseInfo,
	releaseInfo,
	ScanError,
	selectAsset,
} from './src/github.ts';
import { createRecipePolicy, type RecipePolicy } from './src/policy.ts';
import {
	activeFamilies,
	pinRelease,
	type ReleaseLock,
	type ReleaseOptions,
	readRecipe,
	readSelection,
	writeLock,
} from './src/recipe.ts';
import { type Bundle, releaseSession, visitRelease } from './src/release.ts';

export { discoverUnchanged, planRecipes } from './src/discovery.ts';
export { ScanError } from './src/github.ts';
export { createRecipePolicy } from './src/policy.ts';

type CheckFamily = (directory: string) => void | Promise<void>;
type Failure = (id: string, error: unknown) => void;
interface Change {
	id: string;
	name: string;
	changed: string[];
}

export interface ReleaseUpdate {
	key: string;
	directory: string;
	accepted: ReleaseLock;
	proposed: ReleaseLock;
	families: Change[];
	inventory: { added: string[]; removed: string[] };
}

interface CheckOptions {
	batch?: { active: string[]; incremental: boolean } | undefined;
	token?: string;
	policy?: RecipePolicy;
	onUpdate?: (update: ReleaseUpdate) => Promise<void>;
	onFailure?: Failure;
}

export async function checkRelease(
	root: string,
	key: string,
	checkFamily: CheckFamily,
	{ onUpdate, ...options }: CheckOptions = {},
) {
	const result = await stageRelease(
		root,
		key,
		{ ...options, update: true },
		checkFamily,
	);
	if (!result.directory) {
		return;
	}
	try {
		if (!result.accepted) {
			throw new Error('Missing accepted lock');
		}
		await onUpdate?.({
			key,
			directory: result.directory,
			accepted: result.accepted,
			proposed: result.lock,
			families: result.families.toSorted((a, b) => a.id.localeCompare(b.id)),
			inventory: result.inventory,
		});
		return result.lock.fonts[result.families[0].id].tag;
	} catch (error) {
		// Never mark an incomplete copy as a finished review.
		throw new ScanError(`Could not save review for ${key}: ${error}`, {
			cause: error,
		});
	} finally {
		await rm(result.directory, { recursive: true, force: true });
	}
}

export async function stageRelease(
	root: string,
	key: string,
	{
		token,
		update = false,
		batch,
		reviewCredits,
		policy = createRecipePolicy(token),
		onFailure,
	}: ReleaseOptions & Pick<CheckOptions, 'policy' | 'onFailure' | 'batch'>,
	checkFamily: CheckFamily,
) {
	const input = await readRecipe(await readSelection(root, key), { update });
	const { recipe, lock, ids } = input;
	const active = lock ? activeFamilies(input, await policy(ids)) : ids;
	if (batch && !isDeepStrictEqual(batch.active, active.toSorted())) {
		throw new ScanError(
			`Eligible families changed for ${key}; replan the scan`,
		);
	}
	if (lock && !active.length) {
		return { lock, unchanged: true };
	}
	const { repository } = recipe;
	const session = releaseSession(recipe, token, update);
	const candidate: ReleaseLock = { repository, fonts: { ...lock?.fonts } };
	const directory = await mkdtemp(join(tmpdir(), 'fontsource-update-'));
	const families: Change[] = [];
	const failed = new Set<string>();
	const verified = new Map<
		string,
		{
			family: AcceptedFamily;
			inventory: Set<string>;
			credits: Map<string, string>;
		}
	>();
	const added = new Set<string>();
	const removed = new Set<string>();

	function fail(ids: string[], error: unknown) {
		if (!onFailure || error instanceof ScanError) {
			throw error;
		}
		for (const id of ids) {
			if (failed.has(id)) {
				continue;
			}
			failed.add(id);
			onFailure(id, error);
		}
	}

	async function processRelease(
		info: ReleaseInfo,
		ids: string[],
		includeSelection: boolean,
	) {
		async function visit(id: string, bundle: Bundle) {
			const { archive, release, replay } = bundle;
			const config = recipe.fonts[id];
			const { pin, files } = config;
			if (
				pin &&
				!replay &&
				Date.parse(release.published) <= Date.parse(pin.published)
			) {
				throw new Error(
					`Refusing an older or simultaneous release: ${release.tag}`,
				);
			}
			const previous = verified.get(id);
			verified.delete(id);
			if (config.previous && !update) {
				throw new Error(
					`Locked selectors changed for ${id}; use recipes update to review the new selection`,
				);
			}
			const family =
				previous?.family ??
				(await readFamily(join(root, 'sources', id), config, release));
			const provenance = await session.provenance(bundle, family);
			const destination = join(directory, 'sources', id);
			const stageFiles = async (
				fonts: Map<string, Uint8Array>,
				applying: boolean,
			) => {
				const staged = await stageFamily(
					family,
					destination,
					fonts,
					archive,
					provenance,
					applying,
					pin ? undefined : reviewCredits,
				);
				// The incremental workflow has already built the same local inputs.
				// Always compare accepted bytes and notices and build any proposal.
				if (!batch?.incremental || applying || !update) {
					await checkFamily(destination);
				}
				return staged;
			};
			try {
				const [patterns, replacement] = bundle.selections;
				const initial = selectFonts(archive, patterns);
				if (replay && update) {
					await stageFiles(initial.files, false);
					await rm(destination, { recursive: true });
					if (!includeSelection) {
						verified.set(id, {
							family,
							inventory: archive.inventory,
							credits: initial.credits,
						});
						return;
					}
				}
				// Only an existing, verified ZIP digest binds previously accepted credit files.
				const approved =
					previous?.credits ??
					(replay && 'sha256' in release ? initial.credits : new Map());
				const selected = replacement
					? selectFonts(archive, replacement)
					: initial;
				if (!isDeepStrictEqual(approved, selected.credits)) {
					throw new Error(
						'Additional license notice or changed attribution; review manually',
					);
				}
				if (
					update &&
					pin &&
					!pin.retained &&
					pin.revision === release.revision &&
					('sha256' in pin && 'sha256' in release
						? pin.asset === release.asset && pin.sha256 === release.sha256
						: replay) &&
					!config.previous
				) {
					return;
				}
				const { changed, checksums, reviewedNotice } = await stageFiles(
					selected.files,
					update,
				);
				families.push({ id, name: family.data.family, changed });
				if (lock && !update) {
					return;
				}
				candidate.fonts[id] = pinRelease(
					provenance,
					files,
					checksums,
					reviewedNotice,
				);

				if (previous && pin) {
					for (const path of archive.inventory.difference(previous.inventory)) {
						added.add(
							`${'asset' in release ? release.asset : release.tag}: ${path}`,
						);
					}
					for (const path of previous.inventory.difference(archive.inventory)) {
						removed.add(`${'asset' in pin ? pin.asset : pin.tag}: ${path}`);
					}
				}
			} catch (error) {
				await rm(destination, { recursive: true, force: true });
				throw error;
			}
		}
		await visitRelease(
			session,
			info,
			ids.filter((id) => !failed.has(id)),
			includeSelection,
			visit,
			fail,
		);
	}

	try {
		const latest =
			update || !lock
				? await releaseInfo(repository, undefined, token)
				: undefined;
		if (lock) {
			for (const [pinned, ids] of Map.groupBy(
				active,
				(id) => lock.fonts[id].tag,
			)) {
				try {
					const info = await releaseInfo(repository, pinned, token);
					const same = latest?.tag_name === pinned;
					if (same && !isDeepStrictEqual(info, latest)) {
						if (!recipe.source) {
							for (const id of ids) {
								selectAsset(recipe.fonts[id], latest);
							}
						}
						throw new Error(`Locked release ${repository}@${pinned} changed`);
					}
					await processRelease(info, ids, !update || same);
				} catch (error) {
					fail(ids, error);
				}
			}
		}
		if (latest) {
			await processRelease(
				latest,
				active.filter((id) => lock?.fonts[id].tag !== latest.tag_name),
				true,
			);
		}
		if (lock && !families.length) {
			await rm(directory, { recursive: true, force: true });
			return { lock, unchanged: true };
		}
		if (lock && update) {
			for (const id of Object.keys(lock.fonts)) {
				if (!active.includes(id)) {
					candidate.fonts[id] = { ...lock.fonts[id], retained: true };
				}
			}
		}
		const result = lock && !update ? lock : candidate;
		await writeLock(directory, key, result);
		return {
			directory,
			accepted: lock,
			lock: result,
			families,
			inventory: { added: [...added], removed: [...removed] },
		};
	} catch (error) {
		await rm(directory, { recursive: true, force: true });
		throw error;
	}
}
