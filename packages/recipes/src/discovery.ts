import { RevisionSchema } from '@fontsource-utils/formats/registry';
import { forEachConcurrent } from '@fontsource-utils/registry/concurrency';
import { z } from 'zod';

import { fontFilename, matchesFile, noticeFilename } from './archive.ts';
import { matchingAssets, request, ScanError } from './github.ts';
import { createRecipePolicy } from './policy.ts';
import {
	activeFamilies,
	type Recipe,
	readRecipe,
	readSelection,
	type Selection,
} from './recipe.ts';

const repository = z.object({
	nameWithOwner: z.string(),
	latestRelease: z.object({
		tagName: z.string(),
		tagCommit: z.object({ oid: RevisionSchema }),
		publishedAt: z.iso.datetime(),
		releaseAssets: z
			.object({
				pageInfo: z.object({ hasNextPage: z.boolean() }),
				nodes: z.array(
					z.object({ name: z.string(), digest: z.string().nullish() }),
				),
			})
			.optional(),
	}),
});

const responseSchema = z.object({
	data: z.record(z.string(), z.unknown()).nullish(),
	errors: z
		.array(
			z.object({
				type: z.string().optional(),
				message: z.string(),
				path: z.array(z.union([z.string(), z.number()])).optional(),
			}),
		)
		.optional(),
});

interface Entry {
	item: PlanEntry;
	recipe: Recipe;
}

type Upstream = z.infer<typeof repository>;
type Assets = NonNullable<Upstream['latestRelease']['releaseAssets']>['nodes'];

function matchesFiles(config: Selection, assets: Assets) {
	const { pin, files, license, requireReleaseNotice } = config;
	// A loose notice is not covered by a font digest. Replay it in full.
	if (
		!pin ||
		requireReleaseNotice ||
		assets.some(({ name }) => name === license || noticeFilename(name))
	) {
		return false;
	}
	const pending = new Map(Object.entries(pin.originals));
	if (!pending.size) {
		return false;
	}
	for (const { name, digest } of assets) {
		if (!fontFilename(name)) {
			continue;
		}
		if (/[\\/:\p{Cc}]/u.test(name)) {
			return false;
		}
		if (!matchesFile(name, files)) {
			continue;
		}
		const path = `files/${name}`;
		if (!pending.has(path) || digest !== `sha256:${pending.get(path)}`) {
			return false;
		}
		pending.delete(path);
	}
	return pending.size === 0;
}

function matches(
	{ tagName, tagCommit, publishedAt, releaseAssets }: Upstream['latestRelease'],
	{ recipe, item: { active } }: Entry,
) {
	return active.every((id) => {
		const config = recipe.fonts[id];
		const { pin } = config;
		if (
			!pin ||
			tagName !== pin.tag ||
			tagCommit.oid !== pin.revision ||
			publishedAt !== pin.published
		) {
			return false;
		}
		// The tag commit binds the entire repository tree, not release assets.
		if (recipe.source === 'repository') {
			return true;
		}
		if (!releaseAssets || releaseAssets.pageInfo.hasNextPage) {
			return false;
		}
		if (recipe.source === 'assets') {
			return matchesFiles(config, releaseAssets.nodes);
		}
		const assets = matchingAssets(releaseAssets.nodes, config.asset);
		return (
			'asset' in pin &&
			assets.length === 1 &&
			assets[0].name === pin.asset &&
			assets[0].digest === `sha256:${pin.sha256}`
		);
	});
}

interface PlanEntry {
	key: string;
	families: string[];
	active: string[];
	status: 'replay' | 'current' | 'newer' | 'paused';
}

// The plan is a work list, never evidence that downloaded bytes are valid.
export async function planRecipes(
	root: string,
	keys: Iterable<string>,
	token: string | undefined,
	policy = createRecipePolicy(token),
	full = false,
) {
	const inputs: Entry[] = [];
	const plan: PlanEntry[] = [];
	const parsed = new Map<PlanEntry, Awaited<ReturnType<typeof readRecipe>>>();
	await forEachConcurrent([...keys], async (key) => {
		const item: PlanEntry = { key, families: [], active: [], status: 'replay' };
		plan.push(item);
		// Invalid pairs still go through the ordinary per-recipe error reporter.
		const selection = await readSelection(root, key).catch(() => undefined);
		if (!selection) {
			return;
		}
		item.families = selection.ids.toSorted();
		const input = await readRecipe(selection, { update: true }).catch(
			() => undefined,
		);
		if (input) {
			parsed.set(item, input);
		}
	});
	if (parsed.size) {
		const updates = await policy(
			[...parsed.values()].flatMap((input) => input.ids),
		);
		for (const [item, input] of parsed) {
			const { recipe } = input;
			const active = activeFamilies(input, updates).sort();
			item.active = active;
			if (!active.length) {
				item.status = 'paused';
				continue;
			}
			if (
				full ||
				active.some((id) => {
					const config = recipe.fonts[id];
					return config.pin?.retained || config.credits || config.previous;
				})
			) {
				continue;
			}
			inputs.push({ item, recipe });
		}
	}
	await discover(inputs, token);
	return plan.sort((a, b) => a.key.localeCompare(b.key));
}

async function discover(inputs: Entry[], token: string | undefined) {
	const repos = [...Map.groupBy(inputs, ({ recipe }) => recipe.repository)];
	for (let start = 0; start < repos.length; start += 25) {
		const batch = repos.slice(start, start + 25);
		const fields = batch.map(([slug, entries], index) => {
			const assets = entries.some(
				(entry) => entry.recipe.source !== 'repository',
			)
				? 'releaseAssets(first:100) { pageInfo { hasNextPage } nodes { name digest } }'
				: '';
			const [owner, name] = slug
				.split('/')
				.map((value) => JSON.stringify(value));
			return `r${index}: repository(owner:${owner},name:${name}) {
				nameWithOwner
				latestRelease {
					tagName tagCommit { oid } publishedAt
					${assets}
				}
			}`;
		});
		const response = await request(
			'https://api.github.com/graphql',
			'application/json',
			token,
			`query { ${fields.join('\n')} }`,
		);
		const { data, errors } = responseSchema.parse(await response.json());
		if (
			errors?.some(
				(error) =>
					error.type === 'RATE_LIMITED' || /rate limit/i.test(error.message),
			)
		) {
			throw new ScanError(
				'GitHub GraphQL rate limit reached; wait for quota reset before retrying.',
			);
		}
		if (
			errors?.some(
				(error) => error.type === 'FORBIDDEN' || error.type === 'UNAUTHORIZED',
			)
		) {
			throw new ScanError(
				'GitHub discovery access denied; check the installation permissions',
			);
		}
		if (!data) {
			throw new Error('GitHub release discovery failed');
		}
		for (const [index, [, entries]] of batch.entries()) {
			const repo = repository.safeParse(data[`r${index}`]);
			if (
				!repo.success ||
				errors?.some(
					(error) => !error.path?.length || error.path[0] === `r${index}`,
				)
			) {
				continue;
			}
			for (const entry of entries) {
				const { item } = entry;
				if (
					repo.data.nameWithOwner.toLowerCase() !==
					entry.recipe.repository.toLowerCase()
				) {
					continue;
				}
				const latest = repo.data.latestRelease;
				if (matches(latest, entry)) {
					item.status = 'current';
				} else if (
					item.active.every((id) => {
						const pin = entry.recipe.fonts[id].pin;
						return (
							pin &&
							pin.tag !== latest.tagName &&
							Date.parse(latest.publishedAt) > Date.parse(pin.published)
						);
					})
				) {
					item.status = 'newer';
				}
			}
		}
	}
}

export async function discoverUnchanged(
	root: string,
	keys: Iterable<string>,
	token: string,
	policy = createRecipePolicy(token),
) {
	const plan = await planRecipes(root, keys, token, policy);
	return new Set(
		plan.filter((item) => item.status === 'current').map((item) => item.key),
	);
}
