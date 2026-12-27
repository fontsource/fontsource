import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import * as data from '@fontsource-utils/registry/data';
import { onTestFinished, vi } from 'vitest';

export async function mockRecipeRegistry(root: string) {
	const registry = join(root, 'registry');
	await mkdir(join(registry, 'families/google'), { recursive: true });
	await copyFile(
		join(data.registryData, 'upstreams.json'),
		join(registry, 'upstreams.json'),
	);
	const { readCommunityUpdates } = data;
	const lookup = vi
		.spyOn(data, 'readCommunityUpdates')
		.mockImplementation((ids) => readCommunityUpdates(ids, registry));
	onTestFinished(() => lookup.mockRestore());
	return registry;
}

export async function registerCommunityFamily(
	registry: string,
	status: 'active' | 'deprecated',
) {
	const record = JSON.parse(
		await readFile(
			join(data.registryData, 'families/google/abel/family.json'),
			'utf8',
		),
	);
	await data.writeJson(
		join(registry, 'families/fontsource/recursive/family.json'),
		{
			...record,
			status,
		},
	);
}
