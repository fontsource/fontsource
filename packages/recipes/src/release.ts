import { isDeepStrictEqual } from 'node:util';

import { SelectionError, unpack } from './archive.ts';
import { type AcceptedFamily, selectFonts } from './family.ts';
import {
	downloadAsset,
	downloadNotice,
	type ReleaseInfo,
	requireDescendant,
	resolveRevision,
	selectAsset,
} from './github.ts';
import type { Recipe, Release } from './recipe.ts';
import { looseFonts, noticeUrl } from './sources.ts';
import { loadTree, treeFonts } from './tree.ts';

type Asset = ReleaseInfo['assets'][number];
interface ZipMember {
	id: string;
	pin: { sha256: string } | undefined;
	selections: Bundle['selections'];
}

// A partially accepted release can be visited twice: first for siblings
// already at Latest, then for siblings catching up. Keep just that tree.
export function releaseSession(recipe: Recipe, token?: string, update = false) {
	let latest:
		| { revision: string; tree: ReturnType<typeof loadTree> }
		| undefined;
	function getTree(revision: string, includeSelection: boolean) {
		if (latest?.revision === revision) {
			return latest.tree;
		}
		const tree = loadTree(recipe.repository, revision, token);
		if (update && includeSelection) {
			latest = { revision, tree };
		}
		return tree;
	}
	// Keep only the last verified pair and one submission tree across siblings.
	let ancestry: string | undefined;
	let submission: Awaited<ReturnType<typeof loadTree>> | undefined;
	// A matching older release is a tracking reference, not the source
	// of the submitted files. Compare both selections independently on edits.
	async function provenance(
		bundle: Bundle,
		{ recipe: config, revision: accepted }: AcceptedFamily,
	): Promise<Release> {
		const { release, archive } = bundle;
		const { revision } = release;
		if (recipe.source !== 'repository' || revision === accepted) {
			return release;
		}
		const advancing = config.pin && !bundle.replay;
		const [from, to] = advancing ? [accepted, revision] : [revision, accepted];
		const pair = `${from}...${to}`;
		if (ancestry !== pair) {
			await requireDescendant(recipe.repository, from, to, token);
			ancestry = pair;
		}
		if (advancing) {
			return release;
		}
		if (submission?.revision !== accepted) {
			submission = await loadTree(recipe.repository, accepted, token);
		}
		const submitted = await treeFonts(
			submission,
			config,
			bundle.selections.flat(),
		);
		if (
			submitted.notice !== archive.notice ||
			submitted.supplement !== archive.supplement ||
			bundle.selections.some(
				(patterns) =>
					!isDeepStrictEqual(
						selectFonts(archive, patterns),
						selectFonts(submitted, patterns),
					),
			)
		) {
			throw new Error(
				'Selected fonts or notices differ between the release and the accepted commit',
			);
		}
		return { ...release, acceptedRevision: accepted };
	}
	return { recipe, token, getTree, provenance };
}
export interface Bundle {
	release: Release;
	replay: boolean;
	archive: ReturnType<typeof unpack>;
	// Only a selector edit on the pinned tag needs two independent selections.
	selections: [files: string[]] | [accepted: string[], replacement: string[]];
}

// Resolve a tag once, then download one ZIP at a time even when many families
// share it. License locations can differ between editions.
export async function visitRelease(
	{ recipe, token, getTree }: ReturnType<typeof releaseSession>,
	info: ReleaseInfo,
	ids: string[],
	includeSelection: boolean,
	visit: (id: string, bundle: Bundle) => Promise<void>,
	fail: (ids: string[], error: unknown) => void,
) {
	const { tag_name: tag, published_at: published } = info;
	const { repository } = recipe;
	if (!ids.length) {
		return;
	}
	const revision = await resolveRevision(repository, tag, token);
	const identity = { tag, published, revision };
	const groups = new Map<Asset, ZipMember[]>();
	const notices = new Map<string, Promise<string>>();
	let tree: ReturnType<typeof loadTree> | undefined;

	function getNotice(url: string) {
		const notice = notices.get(url) ?? downloadNotice(url);
		notices.set(url, notice);
		return notice;
	}

	function failGroup(members: ZipMember[], error: unknown) {
		fail(
			members.map(({ id }) => id),
			error,
		);
	}

	function changedRelease() {
		return new Error(
			`Locked release ${tag} changed; check the tag and files before proceeding`,
		);
	}

	async function visitBundle(
		bytes: Uint8Array,
		release: Extract<Release, { asset: string }>,
		members: ZipMember[],
	) {
		const config = recipe.fonts[members[0].id];
		const patterns = members.flatMap(({ selections }) => selections.flat());
		let archive: ReturnType<typeof unpack>;
		try {
			archive = unpack(bytes, config.license, patterns, config.creditFile);
		} catch (error) {
			if (!(error instanceof SelectionError) || members.length === 1) {
				failGroup(members, error);
				return;
			}
			// The common case only inflates once. A separate edition's notice or
			// aggregate size mustn't block an otherwise valid family.
			for (const member of members) {
				await visitBundle(bytes, release, [member]);
			}
			return;
		}
		for (const { id, pin, selections } of members) {
			try {
				const url = noticeUrl(recipe.fonts[id], revision);
				if ((await getNotice(url)) !== archive.notice) {
					throw new Error(`Bundled license differs from ${url}`);
				}
				if (pin && pin.sha256 !== release.sha256) {
					throw changedRelease();
				}
				await visit(id, {
					archive,
					release,
					replay: !!pin,
					selections,
				});
			} catch (error) {
				fail([id], error);
			}
		}
	}

	for (const id of ids) {
		try {
			const config = recipe.fonts[id];
			const pin = config.pin?.tag === tag ? config.pin : undefined;
			if (pin && (pin.revision !== revision || pin.published !== published)) {
				throw changedRelease();
			}

			// Historical tags replay only the accepted selection. On a same-tag
			// edit, check it and the replacement against the same download.
			const previous = pin && config.previous;
			const selections: Bundle['selections'] =
				previous && includeSelection
					? [previous, config.files]
					: [previous ?? config.files];
			if (recipe.source) {
				const patterns = selections.flat();
				let archive: Bundle['archive'];
				if (recipe.source === 'repository') {
					tree ??= getTree(revision, includeSelection);
					archive = await treeFonts(await tree, config, patterns);
				} else {
					const notice = await getNotice(noticeUrl(config, revision));
					archive = await looseFonts(config, info, patterns, notice);
				}
				await visit(id, {
					archive,
					replay: !!pin,
					selections,
					release: { ...identity, source: recipe.source },
				});
				continue;
			}
			const locked = pin && 'asset' in pin ? pin : undefined;
			const zip = selectAsset(
				config,
				info,
				includeSelection ? undefined : locked?.asset,
			);
			if (locked && zip.name !== locked.asset) {
				throw new Error(
					'Selected ZIP differs from the accepted asset on the same tag',
				);
			}
			if (locked && zip.digest && zip.digest !== `sha256:${locked.sha256}`) {
				throw changedRelease();
			}
			const group = groups.get(zip) ?? [];
			group.push({ id, pin: locked, selections });
			groups.set(zip, group);
		} catch (error) {
			fail([id], error);
		}
	}

	for (const [zip, group] of groups) {
		let asset: Awaited<ReturnType<typeof downloadAsset>>;
		try {
			asset = await downloadAsset(repository, tag, zip);
		} catch (error) {
			failGroup(group, error);
			continue;
		}
		const release = { ...identity, asset: zip.name, sha256: asset.sha256 };
		for (const members of Map.groupBy(group, ({ id }) => {
			const config = recipe.fonts[id];
			return [config.license, config.creditFile].join('/');
		}).values()) {
			await visitBundle(asset.bytes, release, members);
		}
	}
}
