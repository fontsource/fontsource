import { hash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { registryClient } from '../bundled.ts';

export function digest(data: Uint8Array | string) {
	return hash('sha256', data);
}

export function errorCode(error: unknown) {
	return error instanceof Error && 'code' in error ? error.code : undefined;
}

export async function read(path: string) {
	try {
		return await readFile(path);
	} catch (error) {
		if (errorCode(error) !== 'ENOENT') {
			throw error;
		}
	}
	return undefined;
}

export async function readVerified(path: string, hash: string) {
	const bytes = await read(path);
	if (bytes && digest(bytes) === hash) {
		return bytes;
	}
	return undefined;
}

export async function save(path: string, data: Uint8Array | string) {
	await mkdir(dirname(path), { recursive: true });
	const temporary = `${path}.${randomUUID()}`;
	try {
		await writeFile(temporary, data, { flag: 'wx' });
		await rename(temporary, path);
	} catch (error) {
		await rm(temporary, { force: true });
		throw error;
	}
}

// A CI runner may mount a prewarmed cache read-only. Offline builds can
// still derive new files from verified inputs. Never skip writing output.
export async function saveCache(
	path: string,
	data: Uint8Array | string,
	offline: boolean,
) {
	try {
		await save(path, data);
		return true;
	} catch (error) {
		const code = errorCode(error);
		if (code !== 'EROFS' && code !== 'EACCES' && code !== 'EPERM') {
			throw error;
		}
		if (offline) {
			return false;
		}
		throw new Error(
			`Cannot write the font cache at ${dirname(path)}. Set cacheDir to a writable directory.`,
			{ cause: error },
		);
	}
}

// Deduplicate in-flight work, not completed results or failures.
export function inFlight<T>() {
	const pending = new Map<string, Promise<T>>();
	return (key: string, run: () => Promise<T>) => {
		const current = pending.get(key);
		if (current !== undefined) {
			return current;
		}
		const task = run().finally(() => pending.delete(key));
		pending.set(key, task);
		return task;
	};
}

interface FontFile {
	bytes: Uint8Array;
	origin: string;
}

const downloading = inFlight<FontFile | undefined>();

export async function fontFile(
	cache: string,
	hash: string,
	offline: boolean,
	artifact?: { url: string; local: () => Promise<FontFile | undefined> },
) {
	const path = join(cache, artifact ? 'prepared' : 'sources', hash);
	async function load() {
		const bytes = await readVerified(path, hash);
		if (bytes) {
			return { bytes, origin: artifact ? 'prepared cache' : 'source cache' };
		}
		const local = await artifact?.local();
		if (local) {
			const saved = await saveCache(path, local.bytes, offline);
			return saved
				? local
				: { ...local, origin: `${local.origin} (cache read-only)` };
		}
		if (offline) {
			if (artifact) {
				return;
			}
			throw new Error(
				`Missing or corrupt offline font source. Restore ${cache} after installing dependencies or run once with offline: false.`,
			);
		}
		const { fetchRegistryInput, registryOrigin } = await registryClient();
		const url = artifact?.url ?? `/v1/registry/sources/${hash}`;
		const response = await fetchRegistryInput(
			new URL(`${registryOrigin}${url}`),
			{
				redirect: 'error',
				signal: AbortSignal.timeout(60_000),
			},
		);
		if (artifact && response.status === 404) {
			return;
		}
		if (!response.ok) {
			throw new Error(`Cannot download font: HTTP ${response.status}`);
		}
		const data = await response.bytes();
		if (digest(data) !== hash) {
			throw new Error(
				`${artifact ? 'Prepared font' : 'Font source'} integrity mismatch: ${hash}`,
			);
		}
		await saveCache(path, data, offline);
		return {
			bytes: data,
			origin: artifact ? 'prepared download' : 'source download',
		};
	}
	// An offline build must neither initiate nor join a network request.
	return offline ? load() : downloading(path, load);
}
