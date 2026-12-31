import {
	familySchema,
	upstreamsSchema,
} from '@fontsource-utils/formats/family';
import { parseJson } from '@fontsource-utils/formats/json';
import { RevisionSchema } from '@fontsource-utils/formats/registry';
import { IdSchema } from '@fontsource-utils/formats/views';
import { planCommunityUpdates } from '@fontsource-utils/providers/lifecycle';
import { z } from 'zod';

import { download, readBytes, request, ScanError } from './github.ts';

const api = 'https://api.github.com/repos/fontsource/fontsource';
const directory = z.object({
	truncated: z.literal(false),
	tree: z
		.array(
			z.object({
				type: z.literal('tree'),
				mode: z.literal('040000'),
				path: IdSchema,
			}),
		)
		.min(1),
});
const statusSchema = z.object({ status: familySchema.shape.status });

async function snapshot(token?: string) {
	const head = await request(
		`${api}/commits/main`,
		'application/vnd.github.sha',
		token,
	);
	const revision = RevisionSchema.parse((await head.text()).trim());
	const root = `https://raw.githubusercontent.com/fontsource/fontsource/${revision}/registry/data`;
	async function families(provider: 'google' | 'fontsource') {
		const response = await request(
			`${api}/git/trees/${revision}:registry/data/families/${provider}`,
			'application/vnd.github+json',
			token,
		);
		const bytes = await readBytes(response, 2 * 1024 * 1024);
		const { tree } = directory.parse(parseJson(bytes.toString('utf8')));
		return new Set(tree.map((entry) => entry.path));
	}
	async function read(path: string): Promise<unknown> {
		const bytes = await download(`${root}/${path}`, 2 * 1024 * 1024);
		return parseJson(bytes.toString('utf8'));
	}
	const [google, community, upstreams] = await Promise.all([
		families('google'),
		families('fontsource'),
		read('upstreams.json'),
	]);
	const { googleFonts } = upstreamsSchema.parse(upstreams);
	const statuses = new Map<string, z.infer<typeof statusSchema>['status']>();
	return async (ids: readonly string[]) => {
		for (const id of ids) {
			if (community.has(id) && !google.has(id) && !statuses.has(id)) {
				const { status } = statusSchema.parse(
					await read(`families/fontsource/${id}/family.json`),
				);
				statuses.set(id, status);
			}
		}
		return planCommunityUpdates(google, statuses, googleFonts.heldMigrations);
	};
}

// One immutable registry revision per invocation, shared by discovery and replay.
// Never interpret a failed request as an unregistered (and thus eligible) ID.
export function createRecipePolicy(token?: string) {
	let pending: ReturnType<typeof snapshot> | undefined;
	return async (ids: readonly string[]) => {
		try {
			pending ??= snapshot(token);
			const lookup = await pending;
			return await lookup(ids);
		} catch (error) {
			if (error instanceof ScanError) {
				throw error;
			}
			throw new ScanError(`Cannot determine current font ownership: ${error}`, {
				cause: error,
			});
		}
	};
}

export type RecipePolicy = ReturnType<typeof createRecipePolicy>;
