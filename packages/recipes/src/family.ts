import { cp, lstat, readFile, writeFile } from 'node:fs/promises';
import { basename, join, posix } from 'node:path';

import { sha256 as digest } from '@fontsource-utils/formats/content';
import { sourceFamilySchema } from '@fontsource-utils/formats/family';

import { normalizeNotice, type unpack } from './archive.ts';
import { noticeUrl } from './github.ts';
import type { Recipe } from './recipe.ts';

export async function readFamily(
	source: string,
	{ repository, license }: Recipe,
	accepted: string,
) {
	const data: unknown = JSON.parse(
		await readFile(join(source, 'metadata.json'), 'utf8'),
	);
	const {
		id,
		project,
		sourceFiles,
		license: current,
	} = sourceFamilySchema.parse(data);
	if (
		id !== basename(source) ||
		project?.repository !== `https://github.com/${repository}` ||
		project.revision !== accepted ||
		current.id !== 'OFL-1.1' ||
		current.url !== noticeUrl(repository, accepted, license)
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
	return { id, source, originals };
}

export async function stageFamily(
	{ source, originals }: Awaited<ReturnType<typeof readFamily>>,
	destination: string,
	{ fonts, notice }: ReturnType<typeof unpack>,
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
	for (const path of Object.keys(originals)) {
		const font = fonts.get(posix.basename(path));
		if (!font) {
			throw new Error(`${source}: missing ${path}`);
		}
		if (digest(font) !== originals[path]) {
			throw new Error(`${source}: ${path} differs at the accepted revision`);
		}
		await writeFile(join(destination, path), font);
	}
}
