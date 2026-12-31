import { ok as assert } from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';

import {
	type DeprecationRegistry,
	deprecationRegistrySchema,
	type FamilyProvider,
	familyProviderSchema,
} from '@fontsource-utils/formats/family';
import { IdSchema } from '@fontsource-utils/formats/views';

import { compareStrings, pathExists, readJson } from './shared.ts';

export const repositoryRoot = resolve(import.meta.dirname, '../../..');
export const registryData = join(repositoryRoot, 'registry', 'data');

export function retiredIds(entries: DeprecationRegistry) {
	return new Set(Object.keys(entries).filter((id) => entries[id].retired));
}

export async function readDeprecations(root = registryData) {
	return deprecationRegistrySchema.parse(
		await readJson(join(root, 'deprecations.json')),
	);
}

export const listFiles = async (root: string): Promise<string[]> => {
	const files: string[] = [];
	for (const entry of await readdir(root, {
		recursive: true,
		withFileTypes: true,
	})) {
		if (entry.isDirectory()) {
			continue;
		}
		const path = join(entry.parentPath, entry.name);
		if (entry.isSymbolicLink()) {
			assert(await pathExists(path), `Broken registry symlink: ${path}`);
		}
		files.push(relative(root, path).replaceAll('\\', '/'));
	}
	return files.toSorted(compareStrings);
};

export const parseFamilyKey = (
	key: string,
): { provider: FamilyProvider; id: string } => {
	const [provider, id, ...extra] = key.split('/');
	assert(provider && id && !extra.length, `Invalid family directory ${key}`);
	assert(IdSchema.safeParse(id).success, `Invalid family directory ${key}`);
	return { provider: familyProviderSchema.parse(provider), id };
};

export async function readOwnership(root: string) {
	const owners: Record<FamilyProvider, Set<string>> = {
		google: new Set(),
		fontsource: new Set(),
		'google-icons': new Set(),
	};
	for (const key of await listFamilyKeys(root)) {
		const { provider, id } = parseFamilyKey(key);
		owners[provider].add(id);
	}
	return owners;
}

export const listFamilyKeys = async (root: string): Promise<string[]> => {
	const keys: string[] = [];
	const ids = new Set<string>();
	const familiesRoot = join(root, 'families');
	if (!(await pathExists(familiesRoot))) {
		return keys;
	}
	for (const provider of await readdir(familiesRoot, {
		withFileTypes: true,
	})) {
		if (!provider.isDirectory()) {
			continue;
		}
		for (const family of await readdir(join(familiesRoot, provider.name), {
			withFileTypes: true,
		})) {
			if (family.isDirectory()) {
				const id = family.name;
				assert(!ids.has(id), `Duplicate registry family ID ${id}`);
				ids.add(id);
				keys.push(`${provider.name}/${id}`);
			}
		}
	}
	return keys.toSorted(compareStrings);
};

export const listSubsetIds = async (root: string): Promise<string[]> => {
	const subsetsRoot = join(root, 'subsets');
	if (!(await pathExists(subsetsRoot))) {
		return [];
	}
	return (await readdir(subsetsRoot))
		.filter((filename) => filename.endsWith('.json'))
		.map((filename) => filename.slice(0, -5))
		.toSorted(compareStrings);
};

export { readJson, writeJson } from './shared.ts';
