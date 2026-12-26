import type { ListPublishedPackagesResponse } from '@fontsource-utils/api';
import { strToU8 } from 'fflate';
import { unpackTar } from 'modern-tar';

import { ArchiveError, fetchArchiveResource } from './download';
import { readDesktopFont } from './original-font';
import type { RegistryFamily } from './registry';
import { createZip } from './zip';

type PackageVersions = ListPublishedPackagesResponse[string];

async function readWebPackage(
	id: string,
	kind: string,
	version: string,
	signal?: AbortSignal,
) {
	const scope = kind === 'variable' ? '@fontsource-variable' : '@fontsource';
	const url = `https://registry.npmjs.org/${scope}/${id}/-/${id}-${version}.tgz`;
	const response = await fetchArchiveResource('web-package', url, { signal });
	if (!response.body) {
		throw new ArchiveError('Empty package', 'web-package');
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
	const zip = createZip(new Date(1980, 0, 1));
	zip.add('desktop/LICENSE.txt', strToU8(license.text));
	const uniqueFilenames =
		new Set(sources.map((s) => s.filename.toLowerCase())).size ===
		sources.length;
	for (const source of sources) {
		zip.add(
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
				throw new ArchiveError('Invalid package path', 'invalid-package');
			}
			zip.add(`web/${kind}/${path.join('/')}`, data);
		}
	}
	return zip.finish();
}
