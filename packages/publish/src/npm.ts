import {
	fetchRegistryInput,
	npmOrigin,
} from '@fontsource-utils/registry-client';
import { z } from 'zod';

import { PackageSchema } from './baseline.ts';

const NpmPackageSchema = PackageSchema.extend({
	dist: z.object({ integrity: z.string().startsWith('sha512-') }).optional(),
});

// Only an explicit 404 means that an immutable version is free.
export async function npmPackage(name: string, version: string) {
	const response = await fetchRegistryInput(
		new URL(`${npmOrigin}/${name}/${version}`),
		{ redirect: 'error' },
	);
	if (response.status === 404) {
		return;
	}
	if (!response.ok) {
		throw new Error(
			`Cannot resolve ${name}@${version}: npm returned ${response.status}`,
		);
	}
	const published = NpmPackageSchema.parse(await response.json());
	if (
		published.name !== name ||
		(version !== 'latest' && published.version !== version)
	) {
		throw new Error(`npm package identity mismatch for ${name}@${version}`);
	}
	return published;
}
