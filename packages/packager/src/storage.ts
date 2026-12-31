import {
	lstat,
	mkdir,
	mkdtempDisposable,
	readFile,
	rename,
	writeFile,
} from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { sha256 } from '@fontsource-utils/formats/content';
import { parseJson } from '@fontsource-utils/formats/json';
import { fetchRegistryInput } from '@fontsource-utils/registry-client';

export const readJson = async (path: string): Promise<unknown> =>
	parseJson(await readFile(path, 'utf8'));
export async function exists(path: string) {
	try {
		await lstat(path);
		return true;
	} catch (error) {
		if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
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
	await using temporary = await mkdtempDisposable(
		join(dirname(output), '.fontsource-build-'),
	);
	const result = await build(temporary.path);
	await rename(temporary.path, output);
	return result;
}

interface ObjectRef {
	sha256: string;
	size: number;
}
function checked(ref: ObjectRef, bytes: Buffer, path: string) {
	if (bytes.byteLength !== ref.size || sha256(bytes) !== ref.sha256) {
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
	{ offline = false }: { offline?: boolean } = {},
) {
	const cache = process.env.XDG_CACHE_HOME || join(homedir(), '.cache');
	const key = join(
		cache,
		'fontsource',
		'objects',
		ref.sha256.slice(0, 2),
		ref.sha256,
	);
	if (await exists(key)) {
		return readLocalObject(key, ref);
	}
	if (offline) {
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
	await mkdir(dirname(key), { recursive: true });
	await using tmp = await mkdtempDisposable(join(dirname(key), '.download-'));
	const path = join(tmp.path, 'object');
	await writeFile(path, bytes);
	await rename(path, key);
	return bytes;
}
