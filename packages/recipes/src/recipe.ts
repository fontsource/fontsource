import { lstatSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { RevisionSchema } from '@fontsource-utils/formats/registry';
import { IdSchema, Sha256Schema } from '@fontsource-utils/formats/views';
import { readCommunityUpdates } from '@fontsource-utils/registry/data';
import { parse, stringify } from 'smol-toml';
import { z } from 'zod';

import { planRelease } from './lifecycle.ts';

const recipeSchema = z.strictObject({
	repository: z.string().regex(/^[\w-]+\/[\w-][\w.-]*$/),
	asset: z.string().min(1).default('*.zip'),
	license: z
		.string()
		.regex(/^[\w-][\w.-]*$/)
		.default('OFL.txt'),
	families: z
		.array(IdSchema)
		.min(1)
		.refine((ids) => new Set(ids).size === ids.length),
});

const pinSchema = z.strictObject({
	repository: recipeSchema.shape.repository,
	tag: z
		.string()
		.min(1)
		.refine((tag) => tag !== '.' && tag !== '..'),
	published: z.iso.datetime(),
	revision: RevisionSchema,
	asset: z.string().regex(/^[^/\\]+\.zip$/i),
	sha256: Sha256Schema,
	originals: z.record(IdSchema, z.record(z.string(), Sha256Schema)),
});
export type ReleasePin = z.infer<typeof pinSchema>;
export const lockSchema = pinSchema.extend({
	retained: z.array(pinSchema).min(1).optional(),
});
export type Recipe = z.infer<typeof recipeSchema>;
export type ReleaseLock = z.infer<typeof lockSchema>;
export type ReleaseOptions = {
	tag?: string;
	update?: boolean;
	token?: string;
};

export async function readRecipe(
	root: string,
	key: string,
	{ tag, update }: ReleaseOptions,
) {
	const base = join(root, 'recipes', IdSchema.parse(key));
	const recipe = recipeSchema.parse(
		parse(await readFile(`${base}.toml`, 'utf8')),
	);
	const lock = lstatSync(`${base}.lock`, { throwIfNoEntry: false })
		? lockSchema.parse(parse(await readFile(`${base}.lock`, 'utf8')))
		: undefined;
	if (update && !lock) {
		throw new Error('Establish an accepted lock before checking for updates');
	}
	if (tag !== undefined && lock) {
		throw new Error('--tag is only for initial adoption');
	}
	if (lock && lock.repository !== recipe.repository) {
		throw new Error('Recipe repository differs from the locked repository');
	}
	const updates = lock
		? await readCommunityUpdates(recipe.families)
		: undefined;
	return {
		recipe,
		lock,
		plan: planRelease(recipe.families, lock, updates),
		pinned: update
			? undefined
			: (lock?.tag ?? lockSchema.shape.tag.optional().parse(tag)),
	};
}

export async function writeLock(
	directory: string,
	key: string,
	lock: ReleaseLock,
) {
	const recipes = join(directory, 'recipes');
	await mkdir(recipes);
	await writeFile(join(recipes, `${key}.lock`), stringify(lock));
}
