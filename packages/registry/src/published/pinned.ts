import { packageView } from '@fontsource-utils/formats/content';
import { packageName } from '@fontsource-utils/formats/package-name';
import {
	PreparedArtifactSchema,
	packageViewKey,
	preparedArtifactPrefix,
} from '@fontsource-utils/formats/prepared-artifacts';
import {
	PackageViewSchema,
	type PublishedPackageOutput,
} from '@fontsource-utils/formats/published-packages';
import { Sha256Schema } from '@fontsource-utils/formats/views';
import {
	fetchRegistryInput,
	npmOrigin,
} from '@fontsource-utils/registry-client';
import { z } from 'zod';

import { PROFILE } from '../build/prepared-output.ts';
import { packageOrigin } from './origin.ts';
import { verifyPublishedOutput } from './output.ts';

// Exact output responses (including cached ones) deliberately omit the
// original license URL and source version. Follow the same immutable npm pin.
export async function readPinnedPackage(
	request:
		| Pick<PublishedPackageOutput, 'id' | 'kind' | 'version'>
		| PublishedPackageOutput,
) {
	const { id, kind, version } = request;
	const expected = 'manifest' in request ? request : undefined;
	const name = packageName(id, kind);
	const response = await fetchRegistryInput(
		new URL(`${name}/${version}`, npmOrigin),
	);
	if (!response.ok) {
		throw new Error(`Missing descriptor for ${name}@${version}`);
	}
	const { fontsource } = z
		.object({
			name: z.literal(name),
			version: z.literal(version),
			fontsource: Sha256Schema,
		})
		.parse(await response.json());
	const { readArtifact } = await import('../catalog/storage.ts');
	const { artifact, metadata } = PackageViewSchema.parse(
		await readArtifact(packageViewKey(fontsource), fontsource),
	);
	if (
		expected &&
		packageView(expected.metadata, expected.manifest, artifact).hash !==
			fontsource
	) {
		throw new Error(`Package pin mismatch: ${name}@${version}`);
	}
	const prepared = PreparedArtifactSchema.parse(
		await readArtifact(
			`${preparedArtifactPrefix(id, kind, artifact)}/manifest.json`,
		),
	);
	const output =
		expected ??
		verifyPublishedOutput(id, kind, version, {
			id,
			kind,
			version,
			metadata,
			manifest: prepared.manifest,
		});
	const family = prepared.metadata;
	if (
		prepared.id !== id ||
		prepared.kind !== kind ||
		prepared.artifact !== artifact ||
		prepared.profile !== PROFILE ||
		family.provider !== output.metadata.provider ||
		packageView(output.metadata, prepared.manifest, artifact).hash !==
			fontsource
	) {
		throw new Error(`Wrong prepared origin: ${name}@${version}`);
	}

	return { prepared, output, origin: packageOrigin(family, output.metadata) };
}
