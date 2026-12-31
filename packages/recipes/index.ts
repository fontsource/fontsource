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
import {
	pinRelease,
	type ReleaseLock,
	type ReleaseOptions,
	readRecipe,
	writeLock,
} from './src/recipe.ts';
import { type Bundle, releaseSession, visitRelease } from './src/release.ts';

export { discoverUnchanged } from './src/discovery.ts';
export { ScanError } from './src/github.ts';

type CheckFamily = (directory: string) => void | Promise<void>;
type Failure = (id: string, error: unknown) => void;
type Input = Awaited<ReturnType<typeof readRecipe>>;
type Change = { id: string; changed: string[] };
type Inventory = { added: string[]; removed: string[] };

export async function stageRelease(
	root: string,
	key: string,
	options: ReleaseOptions,
	checkFamily: CheckFamily,
) {
	const input = await readRecipe(root, key, options);
	const failures: { id: string; error: unknown }[] = [];
	const result = await stage(
		root,
		key,
		input,
		checkFamily,
		options,
		options.update ? (id, error) => failures.push({ id, error }) : undefined,
	);
	if (!failures.length) {
		return result;
	}
	if (!result.directory) {
		throw failures[0].error;
	}
	return {
		...result,
		failures: failures.map(({ id, error }) => ({ id, message: String(error) })),
	};
}

export async function checkRelease(
	root: string,
	key: string,
	checkFamily: CheckFamily,
	token?: string,
	onUpdate?: (
		directory: string,
		accepted: ReleaseLock,
		proposed: ReleaseLock,
		inventory: Inventory,
	) => Promise<void>,
	onFailure?: Failure,
) {
	const input = await readRecipe(root, key, {});
	if (!input.lock) {
		throw new Error('Missing accepted lock');
	}
	const result = await stage(
		root,
		key,
		input,
		checkFamily,
		{ token, update: true },
		onFailure,
	);
	if (!result.directory) {
		return;
	}
	try {
		await onUpdate?.(
			result.directory,
			input.lock,
			result.lock,
			result.inventory,
		);
		return result.lock.fonts[result.families[0].id].tag;
	} finally {
		await rm(result.directory, { recursive: true, force: true });
	}
}

async function stage(
	root: string,
	key: string,
	{ recipe, active, lock }: Input,
	checkFamily: CheckFamily,
	{ token, update, reviewCredits }: ReleaseOptions,
	onFailure?: Failure,
) {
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
	const added = new Set<string>(),
		removed = new Set<string>();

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
					`Locked selectors changed for ${id}; use --update to review the new selection`,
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
				await checkFamily(destination);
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
					!!update,
				);
				families.push({ id, changed });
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
			lock: result,
			families,
			inventory: { added: [...added], removed: [...removed] },
		};
	} catch (error) {
		await rm(directory, { recursive: true, force: true });
		throw error;
	}
}
