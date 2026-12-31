import { mkdir, mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';

import { parseJson } from '@fontsource-utils/formats/json';
import { IdSchema } from '@fontsource-utils/formats/views';
import {
	checkRelease,
	createRecipePolicy,
	discoverUnchanged,
	planRecipes,
	ScanError,
	stageRelease,
} from '@fontsource-utils/recipes';
import { z } from 'zod';

import { RecipeReport } from './recipe-report.ts';
import { verify } from './verify.ts';

async function checkFamily(directory: string) {
	await verify(directory, true);
}

// Never approve new attribution in automated checks or when replaying a lock.
async function reviewCredits(id: string, url: string, extra: string) {
	if (!process.stdin.isTTY || !process.stderr.isTTY) {
		return false;
	}
	const prompt = createInterface({
		input: process.stdin,
		output: process.stderr,
	});
	try {
		console.error(
			`Compare sources/${id}/license.txt with ${url}\nSupplement: ${JSON.stringify(extra)}`,
		);
		const answer = await prompt.question(
			`Type ${id} to confirm you reviewed these credits: `,
		);
		return answer === id;
	} finally {
		prompt.close();
	}
}

export interface RecipeOptions {
	all?: boolean;
	out?: string;
	discover?: boolean;
	full?: boolean;
	batch?: string;
}

async function recipeKeys(key: string | undefined) {
	const keys = new Set<string>();
	if (key) {
		keys.add(key);
	} else {
		// Orphaned locks and recipes must both surface in an audit.
		for (const file of await readdir('recipes')) {
			if (/\.(toml|lock)$/.test(file)) {
				keys.add(file.slice(0, -5));
			}
		}
	}
	if (!keys.size) {
		throw new Error('No recipes found');
	}
	return keys;
}

async function readBatch(file: string, keys: Set<string>, discover?: boolean) {
	const batch = z
		.record(
			IdSchema,
			z.strictObject({ active: z.array(IdSchema), incremental: z.boolean() }),
		)
		.parse(parseJson(await readFile(file, 'utf8')));
	if (
		discover ||
		Object.keys(batch).length !== keys.size ||
		[...keys].some((key) => !Object.hasOwn(batch, key))
	) {
		throw new Error('Expected the exact planned recipes without --discover');
	}
	return batch;
}

export async function recipes(
	action: 'lock' | 'check' | 'update' | 'plan',
	key: string | undefined,
	{ all, out, discover, full, batch: file }: RecipeOptions,
) {
	if (key === '') {
		throw new Error('Specify a recipe');
	}
	if (action === 'update' && Boolean(key) === Boolean(all)) {
		throw new Error('Specify a recipe or --all');
	}
	if (out === '') {
		throw new Error('Specify a new output directory');
	}
	const root = process.cwd();
	const token = process.env.FONTSOURCE_GITHUB_TOKEN;
	// Only the GitHub API client needs this credential.
	delete process.env.FONTSOURCE_GITHUB_TOKEN;
	if (action === 'plan' && !full && !token) {
		throw new Error('recipes plan requires FONTSOURCE_GITHUB_TOKEN');
	}
	if (discover && !token) {
		throw new Error('--discover requires FONTSOURCE_GITHUB_TOKEN');
	}
	if (action === 'lock') {
		if (!key) {
			throw new Error('Specify a recipe');
		}
		return stageRelease(root, key, { token, reviewCredits }, checkFamily);
	}
	const keys = await recipeKeys(key);
	const policy = createRecipePolicy(token);
	if (action === 'plan') {
		return planRecipes(root, keys, token, policy, full);
	}
	const batch =
		file === undefined ? undefined : await readBatch(file, keys, discover);
	const unchanged =
		discover && token
			? await discoverUnchanged(root, keys, token, policy)
			: new Set<string>();
	let directory: string | undefined;
	if (action === 'update') {
		if (out) {
			directory = resolve(out);
			await mkdir(directory);
		} else {
			directory = await mkdtemp(join(tmpdir(), 'fontsource-review-'));
		}
	}
	const report = directory ? new RecipeReport(directory) : undefined;
	const failed = new Set<string>();
	const updates: string[] = [];
	for (const name of [...keys].sort()) {
		if (unchanged.has(name)) {
			continue;
		}
		console.error(`Checking recipe: ${name}`);
		const fail = (id: string, error: unknown) => {
			failed.add(name);
			report?.fail(id, error);
			console.error(`${id}:`, error instanceof Error ? error.message : error);
		};
		try {
			const latest = await checkRelease(root, name, checkFamily, {
				token,
				policy,
				batch: batch?.[name],
				onUpdate: report?.add,
				onFailure: (id, error) => fail(`${name}/${id}`, error),
			});
			if (latest) {
				updates.push(`${name} (${latest})`);
			}
		} catch (error) {
			// An interrupted scan cannot replace the previous review.
			if (error instanceof ScanError) {
				throw error;
			}
			fail(name, error);
		}
	}
	await report?.finish({
		keys: [...keys],
		unchanged: unchanged.size,
		failed: [...failed],
	});
	const lines = [`Checked ${keys.size} recipes; ${failed.size} failed.`];
	if (discover) {
		lines.push(
			`Discovery: ${unchanged.size} unchanged; ${keys.size - unchanged.size} selected for replay.`,
		);
	}
	if (failed.size) {
		lines.push(`Failed recipes: ${[...failed].join(', ')}`);
	}
	if (updates.length) {
		lines.push(`Updates available: ${updates.join(', ')}`);
	}
	if (directory) {
		lines.push(`Review directory: ${directory}`);
	}
	const summary = lines.join('\n');
	if (failed.size) {
		throw new Error(summary);
	}
	return summary;
}
