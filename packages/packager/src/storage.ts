import {
	lstat,
	mkdir,
	mkdtemp,
	readFile,
	rename,
	rm,
	writeFile,
} from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { fetchRegistryInput } from '@fontsource-utils/registry-client';

import { digest } from './render/package.ts';

export const readJson = async (path: string): Promise<unknown> =>
	JSON.parse(await readFile(path, 'utf8'));
export async function exists(path: string) {
	try {
		await lstat(path);
		return true;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
			return false;
		}
		throw error;
	}
}

// Never merge an incomplete tree into an existing package or leave stale entrypoints.
export async function stage<T>(
	out: string,
	build: (temporary: string) => Promise<T>,
) {
	const output = resolve(out);
	if (await exists(output)) {
		throw new Error(`Output already exists: ${output}`);
	}
	await mkdir(dirname(output), { recursive: true });
	const temporary = await mkdtemp(join(dirname(output), '.fontsource-build-'));
	try {
		const result = await build(temporary);
		await rename(temporary, output);
		return result;
	} finally {
		await rm(temporary, { recursive: true, force: true });
	}
}

export { forEachConcurrent } from '@fontsource-utils/registry/concurrency';

export interface ObjectRef {
	sha256: string;
	size: number;
}
function checked(ref: ObjectRef, bytes: Buffer, path: string) {
	if (bytes.byteLength !== ref.size || digest(bytes) !== ref.sha256) {
		throw new Error(`${path}: artifact integrity mismatch`);
	}
	return bytes;
}

export async function readLocalObject(path: string, ref: ObjectRef) {
	const file = await lstat(path);
	if (!file.isFile() || file.size !== ref.size) {
		throw new Error(`${path}: artifact integrity mismatch`);
	}
	return checked(ref, await readFile(path), path);
}

export async function readObject(
	ref: ObjectRef,
	url: URL,
	options: { cache?: string; offline?: boolean } = {},
) {
	const cache =
		options.cache ??
		join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'fontsource');
	const key =
		cache && join(cache, 'objects', ref.sha256.slice(0, 2), ref.sha256);
	if (key && (await exists(key))) {
		return readLocalObject(key, ref);
	}
	if (options.offline) {
		throw new Error(`Missing offline object ${ref.sha256}`);
	}
	const response = await fetchRegistryInput(url, { redirect: 'error' });
	if (!response.ok) {
		throw new Error(`${url.pathname}: download failed (${response.status})`);
	}
	// Bound decoded bytes, not Content-Length: the response can be compressed.
	const chunks: Uint8Array[] = [];
	let size = 0;
	for await (const chunk of response.body ?? []) {
		size += chunk.byteLength;
		if (size > ref.size) {
			throw new Error(`${url.pathname}: artifact integrity mismatch`);
		}
		chunks.push(chunk);
	}
	const bytes = checked(ref, Buffer.concat(chunks, size), url.pathname);
	if (key) {
		await mkdir(dirname(key), { recursive: true });
		const tmp = await mkdtemp(join(dirname(key), '.download-'));
		try {
			await writeFile(join(tmp, 'object'), bytes);
			await rename(join(tmp, 'object'), key);
		} finally {
			await rm(tmp, { recursive: true, force: true });
		}
	}
	return bytes;
}
