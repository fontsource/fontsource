import { cp, lstat, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join, posix } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { sha256 as digest } from '@fontsource-utils/formats/content';
import { sourceFamilySchema } from '@fontsource-utils/formats/family';
import { RevisionSchema } from '@fontsource-utils/formats/registry';
import type { z } from 'zod';

import { matchesFile, normalizeNotice, type unpack } from './archive.ts';
import {
	pinnedRevision,
	type Release,
	type ReleaseOptions,
	type Selection,
} from './recipe.ts';
import { noticeUrl } from './sources.ts';

export async function readFamily(
	source: string,
	recipe: Selection,
	release: Release,
) {
	// Validate the submission but retain its original field order and optional fields.
	const data: z.input<typeof sourceFamilySchema> = JSON.parse(
		await readFile(join(source, 'metadata.json'), 'utf8'),
	);
	const { id, project, sourceFiles, license } = sourceFamilySchema.parse(data);
	const { pin } = recipe;
	const accepted = pin
		? pinnedRevision(pin)
		: 'source' in release && release.source === 'repository'
			? RevisionSchema.parse(project?.revision)
			: release.revision;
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
	if (pin && !isDeepStrictEqual(pin.originals, originals)) {
		throw new Error(
			`Accepted originals differ from the lock for ${id}; review the family selection and files`,
		);
	}
	return { id, source, data, originals, revision: accepted, recipe };
}

export type AcceptedFamily = Awaited<ReturnType<typeof readFamily>>;

export function selectFonts(
	bundle: ReturnType<typeof unpack>,
	patterns: string[],
) {
	const files = new Map<string, Uint8Array>();
	const seen = new Set<string>();
	// Credits are relative to the OFL. Notices above a wrapper directory
	// apply to every selection; nested ones only apply to their descendants.
	const dirs = new Set(['.', '..']);
	for (const [path, bytes] of bundle.fonts) {
		if (!matchesFile(path, patterns)) {
			continue;
		}
		const name = posix.basename(path);
		const normalized = name.normalize().toLowerCase();
		if (seen.has(normalized)) {
			throw new Error(`Ambiguous filename: ${name}`);
		}
		seen.add(normalized);
		if (bundle.credits.size) {
			for (
				let dir = posix.dirname(path);
				!dirs.has(dir);
				dir = posix.dirname(dir)
			) {
				dirs.add(dir);
			}
		}
		files.set(`files/${name}`, bytes);
	}
	if (!files.size) {
		throw new Error('No matching font files');
	}
	const credits = new Map(
		[...bundle.credits].filter(([path]) => dirs.has(posix.dirname(path))),
	);
	return { files, credits };
}

async function verifyNotice(
	{ id, source, recipe }: AcceptedFamily,
	{
		notice,
		supplement,
	}: Pick<ReturnType<typeof unpack>, 'notice' | 'supplement'>,
	url: string,
	reviewCredits: ReleaseOptions['reviewCredits'],
) {
	const { credits, creditFile, pin } = recipe;
	const existing = await readFile(join(source, 'license.txt'));
	const accepted = normalizeNotice(existing);
	const mismatch = new Error(
		`${source}: license or attribution changed; review manually`,
	);
	if (!credits) {
		if (accepted !== notice) {
			throw mismatch;
		}
		return;
	}

	// Curated credits must precede or follow the complete upstream notice.
	const extra = accepted.startsWith(`${notice}\n`)
		? accepted.slice(notice.length).replace(/^\n+/, '')
		: accepted.endsWith(`\n${notice}`)
			? accepted.slice(0, -notice.length).replace(/(?<!\n)\n+$/, '')
			: undefined;
	if (!extra || (creditFile && extra !== supplement)) {
		throw mismatch;
	}

	const upstream = digest(notice);
	const local = digest(existing);
	const reviewedNotice = pin?.reviewedNotice;
	if (reviewedNotice) {
		if (
			upstream !== reviewedNotice.upstream ||
			local !== reviewedNotice.accepted
		) {
			throw mismatch;
		}
		return reviewedNotice;
	}
	if (!(await reviewCredits?.(id, url, extra))) {
		throw new Error(
			`Review the supplementary credits for ${id} before adoption`,
		);
	}
	return {
		upstream,
		accepted: local,
		...(creditFile ? { file: creditFile } : {}),
	};
}

export async function stageFamily(
	family: AcceptedFamily,
	destination: string,
	fonts: Map<string, Uint8Array>,
	archive: ReturnType<typeof unpack>,
	provenance: Release,
	update: boolean,
	reviewCredits?: ReleaseOptions['reviewCredits'],
) {
	const { source, data, originals } = family;
	const revision = pinnedRevision(provenance);
	const url = noticeUrl(family.recipe, revision);
	const reviewedNotice = await verifyNotice(
		family,
		archive,
		url,
		reviewCredits,
	);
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
	const checksums: Record<string, string> = {};
	const sourceFiles = data.sourceFiles.filter((file) => fonts.has(file.path));
	for (const path of Object.keys(originals)) {
		if (!fonts.has(path)) {
			if (!update) {
				throw new Error(`${source}: missing ${path}`);
			}
			await rm(join(destination, path));
			changed.push(path);
		}
	}
	for (const [path, font] of [...fonts].sort(([a], [b]) =>
		a < b ? -1 : a > b ? 1 : 0,
	)) {
		checksums[path] = digest(font);
		if (checksums[path] !== originals[path]) {
			if (!update) {
				throw new Error(`${source}: ${path} differs at the accepted revision`);
			}
			changed.push(path);
			if (!Object.hasOwn(originals, path)) {
				// A missing override lets the provider derive variants from the inspected font.
				sourceFiles.push({ path });
			}
			await writeFile(join(destination, path), font);
		}
	}
	// A selector-only migration changes the lock, not the accepted submission.
	if (update && (revision !== family.revision || changed.length)) {
		const metadata = {
			...data,
			sourceFiles,
			project: { ...data.project, revision },
			license: { ...data.license, url },
		};
		sourceFamilySchema.parse(metadata);
		await writeFile(
			join(destination, 'metadata.json'),
			`${JSON.stringify(metadata, null, '\t')}\n`,
		);
	}
	return { changed, checksums, reviewedNotice };
}
