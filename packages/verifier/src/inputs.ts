import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { RegistryFamilyDetailSchema } from '@fontsource-utils/formats/views';
import { readObject } from '@fontsource-utils/packager/storage';
import {
	createArchivePlan,
	type Manifest,
} from '@fontsource-utils/registry/archive-plan';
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
	const plan = await createArchivePlan(registryData, revision);
	const { views }: Manifest = JSON.parse(
		(await plan.manifest.read()).toString(),
	);
	const objects = new Map(plan.objects.map((o) => [o.key, o]));
	async function read({ path, sha256 }: Manifest['views'][number]) {
		const bytes = await objects.get(`views/sha256/${sha256}`)?.read?.();
		if (!bytes) {
			throw new Error(`Missing registry view: ${path}`);
		}
		return JSON.parse(Buffer.from(bytes).toString());
	}
	const subsets: Record<string, unknown> = {};
	for (const view of views) {
		if (view.path.startsWith('subsets/')) {
			const subset = await read(view);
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
			const family = RegistryFamilyDetailSchema.parse(await read(entry));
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
