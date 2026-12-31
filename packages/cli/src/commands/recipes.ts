import { mkdir, mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';

import {
	checkRelease,
	createRecipePolicy,
	discoverUnchanged,
	ScanError,
	stageRelease,
} from '@fontsource-utils/recipes';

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

export type RecipeOptions = {
	all?: boolean;
	out?: string;
	discover?: boolean;
};

export async function recipes(
	action: 'lock' | 'check' | 'update',
	key: string | undefined,
	{ all, out, discover }: RecipeOptions,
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
	if (discover && !token) {
		throw new Error('--discover requires FONTSOURCE_GITHUB_TOKEN');
	}
	if (action === 'lock') {
		if (!key) {
			throw new Error('Specify a recipe');
		}
		return stageRelease(root, key, { token, reviewCredits }, checkFamily);
	}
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
	const policy = createRecipePolicy(token);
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
	const failed: string[] = [];
	const updates: string[] = [];
	for (const name of [...keys].sort()) {
		if (unchanged.has(name)) {
			continue;
		}
		console.error(`Checking recipe: ${name}`);
		let partial = false;
		const fail = (id: string, error: unknown) => {
			partial = true;
			report?.fail(id, error);
			console.error(`${id}:`, error instanceof Error ? error.message : error);
		};
		try {
			const latest = await checkRelease(root, name, checkFamily, {
				token,
				policy,
				onUpdate: report && ((...args) => report.add(name, ...args)),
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
		if (partial) {
			failed.push(name);
		}
	}
	await report?.finish(keys.size, unchanged.size);
	const lines = [`Checked ${keys.size} recipes; ${failed.length} failed.`];
	if (discover) {
		lines.push(
			`Discovery: ${unchanged.size} unchanged; ${keys.size - unchanged.size} selected for replay.`,
		);
	}
	if (failed.length) {
		lines.push(`Failed recipes: ${failed.join(', ')}`);
	}
	if (updates.length) {
		lines.push(`Updates available: ${updates.join(', ')}`);
	}
	if (directory) {
		lines.push(`Review directory: ${directory}`);
	}
	const summary = lines.join('\n');
	if (failed.length) {
		throw new Error(summary);
	}
	return summary;
}
