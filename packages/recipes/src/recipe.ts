import { lstatSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, posix } from 'node:path';

import { RevisionSchema } from '@fontsource-utils/formats/registry';
import { IdSchema, Sha256Schema } from '@fontsource-utils/formats/views';
import { parse, stringify } from 'smol-toml';
import { z } from 'zod';

import type { RecipePolicy } from './policy.ts';

const repository = z.string().regex(/^[\w-]+\/[\w-][\w.-]*$/);
const asset = z.string().min(1);
const filename = z.string().regex(/^[\w-][\w.-]*$/);
const noticePath = z
	.string()
	.refine(
		(path) =>
			path.split('/').every((segment) => filename.safeParse(segment).success),
		'Expected a repository-relative notice path',
	);
const license = z.union([
	noticePath,
	z.strictObject({ repository: noticePath, release: filename }),
]);
const selector = z
	.string()
	.min(1)
	.refine(
		(value) =>
			!value.includes('\\') &&
			!value.split('/').some((part) => !part || part === '.' || part === '..'),
		'Expected a filename or relative glob',
	);

const selectors = z
	.array(selector)
	.min(1)
	.refine(
		(files) => new Set(files).size === files.length,
		'Duplicate selector',
	);
const creditFile = z
	.string()
	.regex(
		/^(?:authors?|credits?|attribution|notice|copyright)(?:\.(?:txt|md))?$/i,
	);
const reviewedNotice = z
	.strictObject({
		upstream: Sha256Schema,
		accepted: Sha256Schema,
		file: creditFile.optional(),
	})
	.optional();
const source = z.enum(['assets', 'repository']);
const tagName = z
	.string()
	.min(1)
	.refine((tag) => tag !== '.' && tag !== '..');
const recipeSchema = z.strictObject({
	repository,
	source: source.optional(),
	asset: asset.optional(),
	fonts: z
		.record(
			IdSchema,
			z.strictObject({
				asset: asset.optional(),
				license,
				credits: z.union([z.literal('local'), creditFile]).optional(),
				files: selectors,
			}),
		)
		.refine(
			(fonts) => Object.keys(fonts).length > 0,
			'Expected at least one font',
		),
});

export const releaseSchema = z.strictObject({
	tag: tagName,
	published: z.iso.datetime(),
	revision: RevisionSchema,
	asset: z.string().regex(/^[^/\\]+\.zip$/i),
	sha256: Sha256Schema,
});

const files = {
	reviewedNotice,
	originals: z.record(
		z.string().regex(/^files\/[^/\\]+\.(?:otf|ttf)$/i),
		Sha256Schema,
	),
	retained: z.literal(true).optional(),
	// Exact basenames are already recorded in originals. Preserve other selectors
	// so a scoped selection can be replayed after the recipe is edited.
	selectors: selectors.optional(),
};
const sourceRelease = releaseSchema
	.omit({ asset: true, sha256: true })
	.extend({ source, acceptedRevision: RevisionSchema.optional() });
export type Release =
	z.infer<typeof releaseSchema> | z.infer<typeof sourceRelease>;
const lockSchema = z.strictObject({
	repository,
	fonts: z.record(
		IdSchema,
		z.union([releaseSchema.extend(files), sourceRelease.extend(files)]),
	),
});

export type Recipe = Awaited<ReturnType<typeof readRecipe>>['recipe'];
export type ReleaseLock = z.infer<typeof lockSchema>;
type ReleasePin = ReleaseLock['fonts'][string];
export function pinnedRevision(pin: Release) {
	return (
		('acceptedRevision' in pin ? pin.acceptedRevision : undefined) ??
		pin.revision
	);
}
// The current recipe and the accepted pin are two distinct selections only
// when a maintainer edits the rules. Exact basenames need no separate lock entry.
function previousFiles(pin: ReleasePin, files: string[]) {
	const locked =
		pin.selectors ??
		Object.keys(pin.originals).map((path) => path.slice('files/'.length));
	const selected = new Set(files);
	return selected.size === locked.length &&
		locked.every((path) => selected.has(path))
		? undefined
		: locked;
}

export function pinRelease(
	release: Release,
	files: string[],
	originals: ReleasePin['originals'],
	notice: ReleasePin['reviewedNotice'],
) {
	const pin: ReleasePin = { ...release, originals };
	if (notice) {
		pin.reviewedNotice = notice;
	}
	if (previousFiles(pin, files)) {
		pin.selectors = files;
	}
	return pin;
}

export interface ReleaseOptions {
	update?: boolean;
	token?: string;
	reviewCredits?: (
		id: string,
		url: string,
		supplement: string,
	) => Promise<boolean>;
}

function selection(
	recipe: z.infer<typeof recipeSchema>,
	id: string,
	pin?: ReleasePin,
) {
	const font = recipe.fonts[id];
	const { license, files } = font;
	const explicit = typeof license !== 'string';
	if (recipe.source && (recipe.asset || font.asset)) {
		throw new Error('Only ZIP recipes can select an asset');
	}
	if (recipe.source === 'repository' && explicit) {
		throw new Error('Repository sources have no separate release notice');
	}
	if (pin) {
		if (
			'acceptedRevision' in pin &&
			pin.acceptedRevision &&
			(recipe.source !== 'repository' || pin.acceptedRevision === pin.revision)
		) {
			throw new Error('Unexpected accepted revision in release lock');
		}
		if (('source' in pin ? pin.source : undefined) !== recipe.source) {
			throw new Error('Recipe source differs from the locked source');
		}
		const credits = pin.reviewedNotice
			? (pin.reviewedNotice.file ?? 'local')
			: undefined;
		if (credits !== font.credits) {
			throw new Error(
				`Reviewed notice differs from the lock for ${id}; review and re-adopt`,
			);
		}
	}
	return {
		repository: recipe.repository,
		pin,
		files,
		previous: pin && previousFiles(pin, files),
		asset: font.asset ?? recipe.asset ?? '*.zip',
		license: explicit ? license.release : posix.basename(license),
		noticePath: explicit ? license.repository : license,
		requireReleaseNotice: explicit,
		credits: font.credits,
		creditFile: font.credits === 'local' ? undefined : font.credits,
	};
}
export type Selection = ReturnType<typeof selection>;

export async function readSelection(root: string, key: string) {
	const base = join(root, 'recipes', IdSchema.parse(key));
	const config = recipeSchema.parse(
		parse(await readFile(`${base}.toml`, 'utf8')),
	);
	return { base, config, ids: Object.keys(config.fonts) };
}

export async function readRecipe(
	{ base, config, ids }: Awaited<ReturnType<typeof readSelection>>,
	{ update }: ReleaseOptions,
) {
	const lock = lstatSync(`${base}.lock`, { throwIfNoEntry: false })
		? lockSchema.parse(parse(await readFile(`${base}.lock`, 'utf8')))
		: undefined;
	if (update && !lock) {
		throw new Error('Missing accepted lock; run recipes lock first');
	}
	if (lock && lock.repository !== config.repository) {
		throw new Error('Recipe repository differs from the locked repository');
	}
	if (
		lock &&
		(ids.length !== Object.keys(lock.fonts).length ||
			ids.some((id) => !Object.hasOwn(lock.fonts, id)))
	) {
		throw new Error('Family selection differs from release lock');
	}
	const recipe = {
		repository: config.repository,
		source: config.source,
		fonts: Object.fromEntries(
			ids.map((id) => [id, selection(config, id, lock?.fonts[id])]),
		),
	};
	return { recipe, lock, ids };
}

export function activeFamilies(
	{ ids, lock }: Awaited<ReturnType<typeof readRecipe>>,
	updates: Awaited<ReturnType<RecipePolicy>>,
) {
	return ids.filter(
		(id) =>
			!updates.paused.has(id) &&
			(!lock?.fonts[id].retained || updates.active.has(id)),
	);
}

export async function writeLock(
	directory: string,
	key: string,
	lock: ReleaseLock,
) {
	const recipes = join(directory, 'recipes');
	await mkdir(recipes);
	await writeFile(
		join(recipes, `${key}.lock`),
		stringify(lockSchema.parse(lock)),
	);
}
