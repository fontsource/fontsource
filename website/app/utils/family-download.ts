import { strToU8, Zip, ZipPassThrough } from 'fflate';
import { unpackTar } from 'modern-tar';

import type { ListPublishedPackagesResponse } from '@/generated/api';
import type { RegistryFamily } from './registry';

export type PackageVersions = ListPublishedPackagesResponse[string];

async function readDesktopFont(
	source: RegistryFamily['sources'][number],
	signal?: AbortSignal,
) {
	const digest = source.sha256.replace(/../g, (hex) =>
		String.fromCharCode(Number.parseInt(hex, 16)),
	);
	const response = await fetch(
		new URL(source.downloadUrl, 'https://api.fontsource.org'),
		{ integrity: `sha256-${btoa(digest)}`, signal },
	);
	if (!response.ok) {
		throw new Error(`Original font unavailable: ${source.filename}`);
	}
	return new Uint8Array(await response.arrayBuffer());
}

async function readWebPackage(
	id: string,
	kind: string,
	version: string,
	signal?: AbortSignal,
) {
	const scope = kind === 'variable' ? '@fontsource-variable' : '@fontsource';
	const url = `https://registry.npmjs.org/${scope}/${id}/-/${id}-${version}.tgz`;
	const response = await fetch(url, { signal });
	if (!response.ok || !response.body) {
		throw new Error(`Web package unavailable: ${scope}/${id}@${version}`);
	}
	return unpackTar(response.body.pipeThrough(new DecompressionStream('gzip')), {
		strict: true,
	});
}

export async function createFamilyArchive(
	{ id, sources, license }: Pick<RegistryFamily, 'id' | 'sources' | 'license'>,
	versions: PackageVersions,
	signal?: AbortSignal,
) {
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
	add('desktop/LICENSE.txt', strToU8(license.text));
	const uniqueFilenames =
		new Set(sources.map((s) => s.filename.toLowerCase())).size ===
		sources.length;
	for (const source of sources) {
		add(
			`desktop/${uniqueFilenames ? source.filename : source.path}`,
			await readDesktopFont(source, signal),
		);
	}
	for (const [kind, version] of Object.entries(versions)) {
		if (!version) {
			continue;
		}
		const entries = await readWebPackage(id, kind, version, signal);
		for (const { header, data } of entries) {
			if (!data) {
				continue;
			}
			const [prefix, ...path] = header.name.split('/');
			if (
				prefix !== 'package' ||
				!path.length ||
				path.some(
					(part) =>
						!part || part === '..' || part === '.' || /[\\:]/.test(part),
				)
			) {
				throw new Error('Invalid package path');
			}
			add(`web/${kind}/${path.join('/')}`, data);
		}
	}
	zip.end();
	return new Blob(parts, { type: 'application/zip' });
}
