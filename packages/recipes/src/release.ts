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
export type Bundle = {
	release: Release;
	replay: boolean;
	archive: ReturnType<typeof unpack>;
	// Only a selector edit on the pinned tag needs two independent selections.
	selections: [files: string[]] | [accepted: string[], replacement: string[]];
};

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
	const groups = new Map<Asset, string[]>();
	const notices = new Map<string, Promise<string>>();
	let tree: ReturnType<typeof loadTree> | undefined;

	function getNotice(url: string) {
		const notice = notices.get(url) ?? downloadNotice(url);
		notices.set(url, notice);
		return notice;
	}
	function pinned(id: string) {
		const { pin } = recipe.fonts[id];
		return pin?.tag === tag ? pin : undefined;
	}

	function selectors(id: string): Bundle['selections'] {
		const { files, previous } = recipe.fonts[id];
		if (!previous || !pinned(id)) {
			return [files];
		}
		return includeSelection ? [previous, files] : [previous];
	}

	async function visitBundle(
		bytes: Uint8Array,
		release: Extract<Release, { asset: string }>,
		members: string[],
	) {
		const config = recipe.fonts[members[0]];
		const patterns = members.flatMap(selectors).flat();
		let archive: ReturnType<typeof unpack>;
		try {
			archive = unpack(bytes, config.license, patterns, config.creditFile);
		} catch (error) {
			if (!(error instanceof SelectionError) || members.length === 1) {
				throw error;
			}
			// The common case only inflates once. A separate edition's notice or
			// aggregate size mustn't block an otherwise valid family.
			for (const id of members) {
				try {
					await visitBundle(bytes, release, [id]);
				} catch (error) {
					fail([id], error);
				}
			}
			return;
		}
		for (const id of members) {
			try {
				const url = noticeUrl(recipe.fonts[id], revision);
				if ((await getNotice(url)) !== archive.notice) {
					throw new Error(`Bundled license differs from ${url}`);
				}
				const pin = pinned(id);
				if (pin && 'sha256' in pin && pin.sha256 !== release.sha256) {
					throw new Error(
						`Locked release ${tag} changed; check the tag and files before proceeding`,
					);
				}
				await visit(id, {
					archive,
					release,
					replay: !!pin,
					selections: selectors(id),
				});
			} catch (error) {
				fail([id], error);
			}
		}
	}

	for (const id of ids) {
		try {
			const pin = pinned(id);
			if (pin && (pin.revision !== revision || pin.published !== published)) {
				throw new Error(
					`Locked release ${tag} changed; check the tag and files before proceeding`,
				);
			}
			const config = recipe.fonts[id];
			if (recipe.source) {
				const selections = selectors(id);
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
			const lockedAsset = pin && 'asset' in pin ? pin.asset : undefined;
			const zip = selectAsset(
				config,
				info,
				includeSelection ? undefined : lockedAsset,
			);
			if (lockedAsset && zip.name !== lockedAsset) {
				throw new Error(
					'Selected ZIP differs from the accepted asset on the same tag',
				);
			}
			if (
				pin &&
				'sha256' in pin &&
				zip.digest &&
				zip.digest !== `sha256:${pin.sha256}`
			) {
				throw new Error(
					`Locked release ${tag} changed; check the tag and files before proceeding`,
				);
			}
			const group = groups.get(zip) ?? [];
			group.push(id);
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
			fail(group, error);
			continue;
		}
		const release = { ...identity, asset: zip.name, sha256: asset.sha256 };
		for (const members of Map.groupBy(group, (id) => {
			const config = recipe.fonts[id];
			return [config.license, config.creditFile].join('/');
		}).values()) {
			try {
				await visitBundle(asset.bytes, release, members);
			} catch (error) {
				fail(members, error);
			}
		}
	}
}
