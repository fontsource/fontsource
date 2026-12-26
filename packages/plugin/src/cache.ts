import { hash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export function digest(data: Uint8Array | string) {
	return hash('sha256', data);
}

export async function read(path: string) {
	try {
		return await readFile(path);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
			throw error;
		}
	}
}

export async function save(path: string, data: Uint8Array | string) {
	await mkdir(dirname(path), { recursive: true });
	const temporary = `${path}.${randomUUID()}`;
	try {
		await writeFile(temporary, data, { flag: 'wx' });
		await rename(temporary, path);
	} finally {
		await rm(temporary, { force: true });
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

const downloading = inFlight<Uint8Array | undefined>();

export async function fontFile(
	cache: string,
	hash: string,
	offline: boolean,
	artifact?: string,
) {
	const path = join(cache, artifact ? 'prepared' : 'sources', hash);
	async function load() {
		const bytes = await read(path);
		if (bytes && digest(bytes) === hash) {
			return bytes;
		}
		if (offline) {
			if (artifact) {
				return;
			}
			throw new Error(
				`Missing or corrupt offline font source. Run once with offline: false to populate ${dirname(path)} or restore the cache.`,
			);
		}
		const { fetchRegistryInput } = await import(
			'@fontsource-utils/registry-client'
		);
		const url = artifact ?? `/v1/registry/sources/${hash}`;
		const response = await fetchRegistryInput(
			new URL(`https://api.fontsource.org${url}`),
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
		await save(path, data);
		return data;
	}
	// An offline build must neither initiate nor join a network request.
	return offline ? load() : downloading(path, load);
}
