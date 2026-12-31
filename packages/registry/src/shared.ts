import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { compareStrings } from '@fontsource-utils/formats/content';
import { parseJson } from '@fontsource-utils/formats/json';

export { compareStrings, sha256 } from '@fontsource-utils/formats/content';

const sortJsonKeys = (value: unknown): unknown => {
	if (Array.isArray(value)) {
		return value.map(sortJsonKeys);
	}
	if (value && typeof value === 'object') {
		return Object.fromEntries(
			Object.entries(value)
				.filter(([, entry]) => entry !== undefined)
				.toSorted(([left], [right]) => compareStrings(left, right))
				.map(([key, entry]) => [key, sortJsonKeys(entry)]),
		);
	}
	return value;
};

export const canonicalJson = (value: unknown): string =>
	`${JSON.stringify(sortJsonKeys(value), null, '\t')}\n`;

export function snapshotSourcePath(directory: string, hash: string) {
	return join(directory, 'sources', hash);
}

export const readJson = async (path: string): Promise<unknown> =>
	parseJson(await readFile(path, 'utf8'));

export const readJsonIfExists = async (path: string): Promise<unknown> => {
	try {
		return await readJson(path);
	} catch (error) {
		if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
			return undefined;
		}
		throw error;
	}
};

export const writeJson = async (
	path: string,
	value: unknown,
): Promise<void> => {
	await mkdir(dirname(path), { recursive: true });
	await writeFile(path, canonicalJson(value));
};

export const pathExists = async (path: string): Promise<boolean> => {
	try {
		await access(path);
		return true;
	} catch (error) {
		if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
			return false;
		}
		throw error;
	}
};
