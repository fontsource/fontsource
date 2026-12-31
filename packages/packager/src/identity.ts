import { readFile } from 'node:fs/promises';

import { sha256 } from '@fontsource-utils/formats/content';
import { describePackage } from '@fontsource-utils/formats/package-metadata';
import type { PreparedArtifact } from '@fontsource-utils/formats/prepared-artifacts';

import { packageContentHash } from './render/content.ts';
import { packageText } from './render/package.ts';

// Keep the order stable: these bytes identify the renderer, not the CLI or publisher.
export async function packagerIdentity() {
	const files = [
		'./render/package.ts',
		'./render/sass.ts',
		'./render/content.ts',
		import.meta.resolve('@fontsource-utils/formats/package-metadata'),
		import.meta.resolve('@fontsource-utils/formats/package-name'),
		import.meta.resolve('@fontsource-utils/formats/content'),
	];
	const sources = await Promise.all(
		files.map((file) => readFile(new URL(file, import.meta.url))),
	);
	return sha256(Buffer.concat(sources));
}

// Compute the expected content independently of the candidate on disk. Replay
// must match this hash, including the CSS bytes from the prepared artifact.
export function preparedPackageHash(
	output: PreparedArtifact,
	artifact = output.artifact,
) {
	const family = output.metadata;
	const text = packageText({
		displayName: family.displayName,
		metadata: describePackage(family, output.manifest),
		manifest: output.manifest,
		license: family.license.id,
		artifact,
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
