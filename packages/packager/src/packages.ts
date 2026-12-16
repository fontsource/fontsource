import { execFileSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { json, writeAssets } from './render/package.ts';
import { localIds, replayPackage } from './replay.ts';
import { stage } from './storage.ts';

// npm flattens the scope separator. Callers separate static and variable archives.
export async function packDirectories(target: string, directories: string[]) {
	await mkdir(target, { recursive: true });
	// Run in a clean directory, not the input tree with its possible npm config.
	execFileSync(
		'npm',
		[
			'pack',
			'--offline',
			'--dry-run=false',
			'--pack-destination',
			resolve(target),
			'--ignore-scripts',
			'--silent',
			...directories.map((path) => resolve(path)),
		],
		{ cwd: target },
	);
}

async function visitPackages(
	from: string,
	output?: { out: string; offline?: boolean },
) {
	const ids = await localIds(from);
	const packages: { id: string; kind: 'static' | 'variable' }[] = [];
	for (const id of ids) {
		for (const kind of ['static', 'variable'] as const) {
			const result = await replayPackage(
				id,
				kind,
				output ? { from, ...output } : { from, textOnly: false },
			);
			if (!result) {
				continue;
			}
			if (output) {
				await writeAssets(join(output.out, 'inventory', kind), [
					{ filename: `${id}.json`, content: json(result.inventory) },
				]);
			}
			packages.push({ id, kind });
		}
	}
	return packages;
}

export async function verifyPackages(from: string) {
	return (await visitPackages(from)).length;
}

export function reproducePackages(from: string, out: string, offline = false) {
	return stage(
		out,
		async (temporary) =>
			(await visitPackages(from, { out: temporary, offline })).length,
	);
}

export function packPackages(from: string, out: string) {
	return stage(out, async (temporary) => {
		const packages = await visitPackages(from);
		for (const kind of ['static', 'variable'] as const) {
			const directories = packages
				.filter((pkg) => pkg.kind === kind)
				.map(({ id }) => join(from, kind, id));
			for (let i = 0; i < directories.length; i += 24) {
				await packDirectories(
					join(temporary, kind),
					directories.slice(i, i + 24),
				);
			}
		}
		return packages.length;
	});
}
