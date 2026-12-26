import { cp, lstat, readFile, writeFile } from 'node:fs/promises';
import { basename, join, posix } from 'node:path';

import { sha256 as digest } from '@fontsource-utils/formats/content';
import { sourceFamilySchema } from '@fontsource-utils/formats/family';
import type { z } from 'zod';

import { normalizeNotice, type unpack } from './archive.ts';
import { noticeUrl } from './github.ts';
import type { Recipe } from './recipe.ts';

export async function readFamily(
	source: string,
	recipe: Recipe,
	accepted: string,
) {
	// Validate the submission but retain its original field order and optional fields.
	const data: z.input<typeof sourceFamilySchema> = JSON.parse(
		await readFile(join(source, 'metadata.json'), 'utf8'),
	);
	const { id, project, sourceFiles, license } = sourceFamilySchema.parse(data);
	if (
		id !== basename(source) ||
		project?.repository !== `https://github.com/${recipe.repository}` ||
		project.revision !== accepted ||
		license.id !== 'OFL-1.1' ||
		license.url !== noticeUrl(recipe, accepted)
	) {
		throw new Error(
			`${source}: expected the accepted project revision and pinned OFL URL`,
		);
	}
	const originals: Record<string, string> = {};
	for (const { path } of sourceFiles) {
		if (path !== `files/${posix.basename(path)}`) {
			throw new Error(`${source}: unsupported path ${path}`);
		}
		originals[path] = digest(await readFile(join(source, path)));
	}
	return { id, source, data, originals };
}

export type AcceptedFamily = Awaited<ReturnType<typeof readFamily>>;

export async function stageFamily(
	{ source, data, originals }: AcceptedFamily,
	destination: string,
	{ fonts, notice }: ReturnType<typeof unpack>,
	revision: string,
	url: string,
) {
	// A curated submission can carry notices absent from the release ZIP.
	const existing = await readFile(join(source, 'license.txt'), 'utf8');
	if (normalizeNotice(existing) !== notice) {
		throw new Error(
			`${source}: license or attribution changed; review manually`,
		);
	}
	await cp(source, destination, {
		recursive: true,
		errorOnExist: true,
		force: false,
		async filter(path) {
			const entry = await lstat(path);
			if (!entry.isFile() && !entry.isDirectory()) {
				throw new Error(`Unexpected source entry: ${path}`);
			}
			return true;
		},
	});
	const changed: string[] = [];
	const updating = data.project?.revision !== revision;
	const checksums: Record<string, string> = {};
	for (const [path, accepted] of Object.entries(originals)) {
		const font = fonts.get(posix.basename(path));
		if (!font) {
			throw new Error(`${source}: missing ${path}`);
		}
		checksums[path] = digest(font);
		if (checksums[path] !== accepted) {
			if (!updating) {
				throw new Error(`${source}: ${path} differs at the accepted revision`);
			}
			changed.push(path);
		}
		await writeFile(join(destination, path), font);
	}
	if (updating) {
		const metadata = {
			...data,
			project: { ...data.project, revision },
			license: { ...data.license, url },
		};
		await writeFile(
			join(destination, 'metadata.json'),
			`${JSON.stringify(metadata, null, '\t')}\n`,
		);
	}
	return { changed, checksums };
}
