import { createHash } from 'node:crypto';
import { posix } from 'node:path';

import { z } from 'zod';

import {
	fontFilename,
	matchesFile,
	normalizeNotice,
	noticeFilename,
	noticeLimit,
	recognizedNotice,
	requireOfl,
} from './archive.ts';
import { download, readBytes, request } from './github.ts';
import { releaseSchema, type Selection } from './recipe.ts';

const entry = z.discriminatedUnion('type', [
	z.object({
		type: z.literal('tree'),
		mode: z.literal('040000'),
		path: z.string(),
	}),
	z.object({
		type: z.literal('blob'),
		mode: z.enum(['100644', '100755']),
		path: z.string(),
		size: z.int().nonnegative(),
		sha: releaseSchema.shape.revision,
	}),
]);
type BlobEntry = Extract<z.infer<typeof entry>, { type: 'blob' }>;
const manifest = z.object({
	sha: releaseSchema.shape.revision,
	truncated: z.literal(false),
	tree: z.array(z.unknown()).max(100_000),
});

// Never treat a partial listing as evidence that a font or a notice disappeared.
export async function loadTree(
	repository: string,
	revision: string,
	token?: string,
) {
	const response = await request(
		`https://api.github.com/repos/${repository}/git/trees/${revision}?recursive=1`,
		'application/vnd.github+json',
		token,
	);
	const bytes = await readBytes(response, 12 * 1024 * 1024);
	const json = new TextDecoder('utf8', { fatal: true }).decode(bytes);
	const data = manifest.parse(JSON.parse(json));
	// GitHub echoes the requested object ID: we query by commit, not by the
	// separate root-tree SHA. Raw URLs must use that same commit.
	if (data.sha !== revision) {
		throw new Error('GitHub tree differs from the resolved commit');
	}
	const seen = new Set<string>();
	const files = new Map<string, BlobEntry>();
	const fonts: string[] = [];
	const notices = new Map<string, BlobEntry[]>();
	for (const item of data.tree) {
		const { data: file } = entry.safeParse(item);
		if (!file) {
			throw new Error(
				'Unsafe or unsupported GitHub tree entry (check for symlinks or submodules)',
			);
		}
		const { path } = file;
		if (
			seen.has(path) ||
			/[\\\p{Cc}]/u.test(path) ||
			path.split('/').some((part) => !part || part === '.' || part === '..')
		) {
			throw new Error('Unsafe or duplicate GitHub tree path');
		}
		seen.add(path);
		if (file.type === 'blob') {
			files.set(path, file);
			if (fontFilename(path)) {
				fonts.push(path);
			} else if (noticeFilename(posix.basename(path))) {
				const dir = posix.dirname(path);
				const entries = notices.get(dir) ?? [];
				entries.push(file);
				notices.set(dir, entries);
			}
		}
	}

	// Siblings share the inventory and verified notice bytes, not the
	// selection or the decision about which notices apply.
	const scopes = new Map<string, Set<string>>();
	function inventory(root: string) {
		let paths = scopes.get(root);
		if (!paths) {
			paths = new Set(fonts.filter((path) => path.startsWith(root)));
			scopes.set(root, paths);
		}
		return paths;
	}
	const verified = new Map<string, Uint8Array>();
	let cachedBytes = 0;
	async function readNotice(file: BlobEntry) {
		const cached = verified.get(file.path);
		if (cached) {
			return cached;
		}
		const bytes = await readBlob(repository, revision, file);
		if (cachedBytes + bytes.length <= 8 * 1024 * 1024) {
			verified.set(file.path, bytes);
			cachedBytes += bytes.length;
		}
		return bytes;
	}
	return { files, repository, revision, inventory, notices, readNotice };
}

async function readBlob(repository: string, revision: string, file: BlobEntry) {
	const { path, size, sha } = file;
	const encoded = path.split('/').map(encodeURIComponent).join('/');
	const bytes = await download(
		`https://raw.githubusercontent.com/${repository}/${revision}/${encoded}`,
		size,
	);
	// Bind the raw response to its Git blob as well as the lock's SHA-256.
	const id = createHash('sha1')
		.update(`blob ${size}\0`)
		.update(bytes)
		.digest('hex');
	if (bytes.length !== size || id !== sha) {
		throw new Error(`Git blob differs from the tree: ${path}`);
	}
	return bytes;
}

export async function treeFonts(
	tree: Awaited<ReturnType<typeof loadTree>>,
	{ noticePath, creditFile }: Selection,
	patterns: string[],
) {
	const { files, repository, revision } = tree;
	const primary = files.get(noticePath);
	if (!primary) {
		throw new Error(`Missing ${noticePath} at the resolved commit`);
	}
	const license = posix.basename(noticePath);
	const root = noticePath.slice(0, -license.length);
	const inventory = tree.inventory(root);
	const selected: BlobEntry[] = [];
	const dirs = new Set<string>();
	function includeParents(path: string) {
		for (
			let dir = posix.dirname(path);
			!dirs.has(dir);
			dir = posix.dirname(dir)
		) {
			dirs.add(dir);
		}
	}
	includeParents(noticePath);
	for (const path of inventory) {
		if (matchesFile(path.slice(root.length), patterns)) {
			const file = files.get(path);
			if (file) {
				selected.push(file);
				includeParents(path);
			}
		}
	}
	const required = new Set<BlobEntry>([primary]);
	for (const dir of dirs) {
		for (const file of tree.notices.get(dir) ?? []) {
			required.add(file);
		}
		const file = files.get(posix.join(dir, license));
		if (file) {
			required.add(file);
		}
	}
	const governing = [...required];
	let total = 0;
	for (const { mode, path, size } of [...governing, ...selected]) {
		if (mode !== '100644' || path.includes(':')) {
			throw new Error(`Unsafe GitHub file: ${path}`);
		}
		total += size;
		if (
			!size ||
			total > 128 * 1024 * 1024 ||
			governing.length + selected.length > 128
		) {
			throw new Error('GitHub selection exceeds download limits');
		}
	}
	if (governing.some((file) => file.size > noticeLimit)) {
		throw new Error('License notice exceeds size limit');
	}
	if (!selected.length) {
		throw new Error(`No matching font files under ${noticePath}`);
	}
	const notice = normalizeNotice(await tree.readNotice(primary));
	requireOfl(notice);
	let supplement: string | undefined;
	for (const file of governing) {
		if (file === primary) {
			continue;
		}
		const bytes = await tree.readNotice(file);
		if (creditFile && file.path === root + creditFile) {
			supplement = normalizeNotice(bytes);
		} else if (!recognizedNotice(file.path, license, bytes, notice)) {
			throw new Error(`Additional or changed repository notice: ${file.path}`);
		}
	}
	const fonts = new Map<string, Uint8Array>();
	for (const file of selected) {
		fonts.set(
			file.path.slice(root.length),
			await readBlob(repository, revision, file),
		);
	}
	return {
		fonts,
		inventory,
		notice,
		supplement,
		credits: new Map<string, string>(),
	};
}
