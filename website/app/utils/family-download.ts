import { strToU8, Zip, ZipPassThrough } from 'fflate';
import { unpackTar } from 'modern-tar';

import type { RegistryFamily } from './registry';

export async function createFamilyArchive(
	{ id, sources, license }: Pick<RegistryFamily, 'id' | 'sources' | 'license'>,
	versions: { static?: string; variable?: string },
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
		add(
			`desktop/${uniqueFilenames ? source.filename : source.path}`,
			new Uint8Array(await response.arrayBuffer()),
		);
	}
	for (const [kind, version] of Object.entries(versions)) {
		if (!version) {
			continue;
		}
		const scope = kind === 'variable' ? '@fontsource-variable' : '@fontsource';
		const url = `https://registry.npmjs.org/${scope}/${id}/-/${id}-${version}.tgz`;
		const response = await fetch(url);
		if (!response.ok || !response.body) {
			throw new Error(`Web package unavailable: ${scope}/${id}@${version}`);
		}
		const entries = await unpackTar(
			response.body.pipeThrough(new DecompressionStream('gzip')),
			{ strict: true },
		);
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
						!part || part === '..' || part === '.' || /[\\\\:]/.test(part),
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
