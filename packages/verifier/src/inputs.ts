import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { RegistryFamilyDetailSchema } from '@fontsource-utils/formats/views';
import { readObject } from '@fontsource-utils/packager/storage';
import { localRegistryViews } from '@fontsource-utils/registry/archive-plan';
import { forEachConcurrent } from '@fontsource-utils/registry/concurrency';
import { registryData, repositoryRoot } from '@fontsource-utils/registry/data';

import type { Specimen } from './specimens.ts';

// Reproject the working tree every time. Only the original bytes are cached.
export async function prepareInputs(
	selected: Specimen[],
	root: string,
	offline: boolean,
) {
	const revision = execFileSync('git', ['rev-parse', 'HEAD'], {
		cwd: repositoryRoot,
		encoding: 'utf8',
	}).trim();
	const views = await localRegistryViews(registryData);
	const subsets: Record<string, unknown> = {};
	for (const view of views) {
		if (view.path.startsWith('subsets/')) {
			const subset = JSON.parse(view.bytes.toString());
			subsets[subset.id] = subset;
		}
	}
	await forEachConcurrent(
		selected,
		async ({ id, variable }) => {
			const entry = views.find((v) => v.path === `families/${id}.json`);
			if (!entry) {
				throw new Error(`Missing registry family: ${id}`);
			}
			const family = RegistryFamilyDetailSchema.parse(
				JSON.parse(entry.bytes.toString()),
			);
			const { distribution, provenance } = family;
			const target = variable
				? distribution.variable?.find(
						(t) => t.style === 'normal' && t.axisKey === 'wght',
					)
				: distribution.static?.find(
						(t) => t.style === 'normal' && t.weight === 400,
					);
			const source = family.sources.find((s) => s.sha256 === target?.source);
			if (
				!target ||
				!source ||
				provenance.type !== 'github' ||
				!provenance.revision
			) {
				throw new Error(`${id}: missing pinned regular face`);
			}
			distribution.static = 'weight' in target ? [target] : undefined;
			distribution.variable = 'axisKey' in target ? [target] : undefined;
			family.previewSource = source.sha256;
			const repo = new URL(provenance.repository).pathname;
			const path = source.path.split('/').map(encodeURIComponent).join('/');
			const url = new URL(
				`https://raw.githubusercontent.com${repo}/${provenance.revision}/${path}`,
			);
			const bytes = await readObject(source, url, { offline });
			const directory = join(root, id);
			await mkdir(join(directory, 'sources'), { recursive: true });
			await writeFile(join(directory, 'sources', source.sha256), bytes);
			await writeFile(
				join(directory, 'snapshot.json'),
				JSON.stringify({ revision, families: [family], subsets }),
			);
		},
		3,
	);
}
