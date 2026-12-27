import { z } from 'zod';

import { matchingAssets, request, ScanError } from './github.ts';
import { type Recipe, type ReleaseLock, readRecipe } from './recipe.ts';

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

type Entry = { key: string; recipe: Recipe; lock: ReleaseLock };

function matches(
	{ nameWithOwner, latestRelease }: z.infer<typeof repository>,
	{ recipe, lock }: Entry,
) {
	const { tagName, tagCommit, publishedAt, releaseAssets } = latestRelease;
	const assets = matchingAssets(releaseAssets.nodes, recipe.asset);
	return (
		nameWithOwner.toLowerCase() === recipe.repository.toLowerCase() &&
		tagName === lock.tag &&
		tagCommit.oid === lock.revision &&
		publishedAt === lock.published &&
		!releaseAssets.pageInfo.hasNextPage &&
		assets.length === 1 &&
		assets[0].name === lock.asset &&
		assets[0].digest === `sha256:${lock.sha256}`
	);
}

// Discovery only. Anything missing, ambiguous or changed gets a full replay.
export async function discoverUnchanged(
	root: string,
	keys: Iterable<string>,
	token: string,
) {
	const inputs: Entry[] = [];
	for (const key of keys) {
		// Leave invalid pairs to the ordinary per-recipe error reporter.
		const input = await readRecipe(root, key, {}).catch(() => undefined);
		if (
			!input?.lock ||
			!input.plan.active.length ||
			input.plan.resuming.length
		) {
			continue;
		}
		const { recipe, lock } = input;
		inputs.push({ key, recipe, lock });
	}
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
