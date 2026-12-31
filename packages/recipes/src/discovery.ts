import { forEachConcurrent } from '@fontsource-utils/registry/concurrency';
import { z } from 'zod';

import { matchingAssets, request, ScanError } from './github.ts';
import { createRecipePolicy } from './policy.ts';
import { type Recipe, readRecipe } from './recipe.ts';

const repository = z.object({
	nameWithOwner: z.string(),
	latestRelease: z.object({
		tagName: z.string(),
		tagCommit: z.object({ oid: z.string() }),
		publishedAt: z.string(),
		releaseAssets: z.object({
			pageInfo: z.object({ hasNextPage: z.boolean() }),
			nodes: z.array(
				z.object({ name: z.string(), digest: z.string().nullish() }),
			),
		}),
	}),
});

const responseSchema = z.object({
	data: z.record(z.string(), z.unknown()).nullish(),
	errors: z
		.array(z.object({ type: z.string().optional(), message: z.string() }))
		.optional(),
});

interface Entry {
	key: string;
	recipe: Recipe;
	active: string[];
}

function matches(
	{ nameWithOwner, latestRelease }: z.infer<typeof repository>,
	{ recipe, active }: Entry,
) {
	const { tagName, tagCommit, publishedAt, releaseAssets } = latestRelease;
	return (
		nameWithOwner.toLowerCase() === recipe.repository.toLowerCase() &&
		!releaseAssets.pageInfo.hasNextPage &&
		active.every((id) => {
			const { pin, asset, previous } = recipe.fonts[id];
			const assets = matchingAssets(releaseAssets.nodes, asset);
			return (
				!!pin &&
				'asset' in pin &&
				!previous &&
				tagName === pin.tag &&
				tagCommit.oid === pin.revision &&
				publishedAt === pin.published &&
				assets.length === 1 &&
				assets[0].name === pin.asset &&
				assets[0].digest === `sha256:${pin.sha256}`
			);
		})
	);
}

// Discovery only. Anything missing, ambiguous or changed gets a full replay.
export async function discoverUnchanged(
	root: string,
	keys: Iterable<string>,
	token: string,
	policy = createRecipePolicy(token),
) {
	const inputs: Entry[] = [];
	await forEachConcurrent([...keys], async (key) => {
		// Leave invalid pairs to the ordinary per-recipe error reporter.
		const input = await readRecipe(root, key, {}, policy).catch(
			(error: unknown) => {
				if (error instanceof ScanError) {
					throw error;
				}
				return undefined;
			},
		);
		if (
			!input?.lock ||
			input.recipe.source ||
			!input.active.length ||
			input.active.some(
				(id) =>
					input.recipe.fonts[id].pin?.retained ||
					input.recipe.fonts[id].credits,
			)
		) {
			return;
		}
		inputs.push({ key, recipe: input.recipe, active: input.active });
	});
	const unchanged = new Set<string>();
	const repos = [...Map.groupBy(inputs, ({ recipe }) => recipe.repository)];
	for (let start = 0; start < repos.length; start += 25) {
		const batch = repos.slice(start, start + 25);
		const fields = batch.map(([slug], index) => {
			const [owner, name] = slug
				.split('/')
				.map((value) => JSON.stringify(value));
			return `r${index}: repository(owner:${owner},name:${name}) {
				nameWithOwner
				latestRelease {
					tagName tagCommit { oid } publishedAt
					releaseAssets(first:100) { pageInfo { hasNextPage } nodes { name digest } }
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
			if (!repo.success) {
				continue;
			}
			for (const entry of entries) {
				if (matches(repo.data, entry)) {
					unchanged.add(entry.key);
				}
			}
		}
	}
	return unchanged;
}
