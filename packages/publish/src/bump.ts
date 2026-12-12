import { consola } from 'consola';
import colors from 'picocolors';
import semver from 'semver';

import { getChanged } from './changed';
import type { BumpFlags, BumpObject, ChangedList } from './types';
import { mergeFlags, writeUpdate } from './utils';

const isIncrement = (value: string) =>
	value === 'major' || value === 'minor' || value === 'patch';

export const isValidBumpArg = (bumpArg: string): boolean =>
	isIncrement(bumpArg) ||
	bumpArg === 'from-package' ||
	semver.valid(bumpArg) !== null;

export const bumpValue = (
	oldVersion: string,
	bumpArg: string,
): string | false => {
	const version = semver.valid(oldVersion);
	if (!version) {
		return false;
	}
	if (isIncrement(bumpArg)) {
		return semver.inc(version, bumpArg) ?? false;
	}
	if (bumpArg === 'from-package') {
		return version;
	}
	return semver.valid(bumpArg) ? bumpArg : false;
};

export const bumpPackages = async (diff: ChangedList, version: string) => {
	// Create bump objects with bumped version
	const bumpObjects: BumpObject[] = [];
	for (const pkg of diff) {
		const newVersion = bumpValue(pkg.version, version);
		if (typeof newVersion !== 'string') {
			throw new TypeError(
				`Failed to bump version for ${pkg.name} for ${pkg.version}`,
			);
		}
		const bumpObject: BumpObject = {
			...pkg,
			bumpVersion: newVersion,
		};
		bumpObjects.push(bumpObject);
	}

	// Print out all new versions and prompt user to continue
	let count = 0;
	for (const pkg of bumpObjects) {
		consola.info(
			colors.magenta(`${pkg.name}: ${pkg.version} --> ${pkg.bumpVersion}`),
		);
		count += 1;
	}
	consola.info(colors.magenta(`${count} packages will be updated.`));

	return bumpObjects;
};

export const bump = async (version: string, options: BumpFlags) => {
	if (!isValidBumpArg(version)) {
		throw new Error('Incorrect bump argument.');
	}
	consola.info(
		`${colors.bold(colors.blue('Verifying packages...'))} ${
			options.forcePublish ? colors.red(colors.bold('[FORCE]')) : ''
		}`,
	);
	const config = await mergeFlags(options);
	const diff = await getChanged(config);
	const bumpObjects = await bumpPackages(diff, version);
	for (const pkg of bumpObjects) {
		await writeUpdate(pkg, { version: true, hash: true });
	}
};
