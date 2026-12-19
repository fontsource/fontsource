import { readFile } from 'node:fs/promises';

import { describePackage } from '@fontsource-utils/registry/package-metadata';
import type { PreparedArtifact } from '@fontsource-utils/registry/prepared-artifacts';
import type { RegistryFamilyDetail } from '@fontsource-utils/registry/views';

import { packageContentHash } from './render/content.ts';
import { digest, packageText } from './render/package.ts';

// Keep the order stable: these bytes identify the renderer, not the CLI or publisher.
export async function packagerIdentity() {
	const files = [
		'./render/package.ts',
		'./render/sass.ts',
		'./render/content.ts',
		import.meta.resolve('@fontsource-utils/registry/package-metadata'),
		import.meta.resolve('@fontsource-utils/registry/prepared-output'),
	];
	const sources = await Promise.all(
		files.map((file) => readFile(new URL(file, import.meta.url))),
	);
	return digest(Buffer.concat(sources));
}

// Compute the expected content independently of the candidate on disk. Replay
// must match this hash, including the CSS bytes from the prepared artifact.
export function preparedPackageHash(
	family: RegistryFamilyDetail,
	output: PreparedArtifact,
) {
	const text = packageText({
		metadata: describePackage(family, output.manifest),
		manifest: output.manifest,
		license: family.license.id,
		artifact: output.artifact,
	});
	return packageContentHash(
		[
			...text.map(({ filename, content }): [string, string] => [
				filename,
				content,
			]),
			['LICENSE', family.license.text],
		],
		Object.fromEntries(output.files.map((file) => [file.path, file])),
	);
}
