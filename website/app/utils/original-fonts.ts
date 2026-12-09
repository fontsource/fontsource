import { strToU8, Zip, ZipPassThrough } from 'fflate';

import type { RegistryFamily } from './registry';

/** Use one registry response for both the license and the content-addressed sources. */
export async function createOriginalFontArchive({
	sources,
	license,
}: Pick<RegistryFamily, 'sources' | 'license'>) {
	const parts: BlobPart[] = [];
	const zip = new Zip((error, chunk) => {
		if (error) {
			throw error;
		}
		parts.push(chunk as BlobPart);
	});
	function add(path: string, bytes: Uint8Array) {
		const file = new ZipPassThrough(path);
		file.mtime = new Date(1980, 0, 1);
		zip.add(file);
		file.push(bytes, true);
	}
	add('LICENSE.txt', strToU8(license.text));
	for (const source of sources) {
		const digest = btoa(
			String.fromCharCode(
				...(source.sha256.match(/../g) ?? []).map((pair) =>
					Number.parseInt(pair, 16),
				),
			),
		);
		const response = await fetch(
			new URL(source.downloadUrl, 'https://api.fontsource.org'),
			{ integrity: `sha256-${digest}` },
		);
		if (!response.ok) {
			throw new Error(`Original font unavailable: ${source.filename}`);
		}
		add(`fonts/${source.path}`, new Uint8Array(await response.arrayBuffer()));
	}
	zip.end();
	return new Blob(parts, { type: 'application/zip' });
}
