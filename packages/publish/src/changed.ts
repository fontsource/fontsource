import { consola } from 'consola';
import fs from 'fs-extra';
import PQueue from 'p-queue';
import path from 'pathe';
import colors from 'picocolors';

import { getHash } from './hash';
import type { ChangedFlags, ChangedList, Context, PackageJson } from './types';
import { getPackages, mergeFlags } from './utils';

// Iterate through all packages in directory and return a list of changed packages
const getChanged = async (ctx: Context) => {
	const changedList: ChangedList = [];
	const queue = new PQueue({ concurrency: 4 });
	const pending: Promise<unknown>[] = [];

	const handleHash = async (packagePath: string, packageJson: PackageJson) => {
		// Get hash of current package and compare with old hash
		const hash = await getHash(packagePath);
		if (packageJson.publishHash !== hash || ctx.force) {
			changedList.push({
				name: packageJson.name,
				hash,
				path: packagePath,
				version: packageJson.version,
			});
		}
	};

	for (const packageDir of ctx.packages) {
		const packages = await getPackages(packageDir);
		for (const packageName of packages) {
			const packagePath = path.join(packageDir, packageName);

			// Check if package.json exists
			const packageJson: PackageJson = await fs.readJson(
				path.resolve(packagePath, 'package.json'),
			);

			if (ctx.exclude?.includes(packageJson.name)) {
				consola.info(`Skipping excluded package ${packageJson.name}`);
				continue;
			}

			pending.push(queue.add(() => handleHash(packagePath, packageJson)));
		}
	}

	await Promise.all(pending);
	return changedList.sort((a, b) => a.path.localeCompare(b.path));
};

const changed = async (options: ChangedFlags) => {
	consola.info(colors.bold(colors.blue('Checking packages...')));
	// CLI flags take precedence over default config
	const config = await mergeFlags(options);
	const diff = await getChanged(config);

	if (diff.length > 0) {
		consola.info(colors.bold(colors.blue('Packages changed:')));
		for (const item of diff) {
			consola.info(item.name);
		}
		consola.info(
			colors.bold(colors.magenta(`${diff.length} packages changed.`)),
		);
	} else {
		consola.info(colors.bold(colors.red('No packages changed.')));
	}
};

export { changed, getChanged };
