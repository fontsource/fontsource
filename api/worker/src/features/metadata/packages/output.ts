import { sha256 } from '@fontsource-utils/registry/content';
import {
	matchesOutput,
	PackageMetadataSchema,
} from '@fontsource-utils/registry/package-metadata';
import { PackageOutputSchema } from '@fontsource-utils/registry/package-output';
import {
	packageViewKey,
	preparedArtifactPrefix,
} from '@fontsource-utils/registry/prepared-artifacts';
import { hasPackageManifest } from '@fontsource-utils/registry/published-packages';
import { Sha256Schema } from '@fontsource-utils/registry/views';
import type { Context } from 'hono';
import { z } from 'zod';

import {
	fetchCachedJson,
	fetchPackageDescriptor,
	UPSTREAM_URLS,
	UpstreamNotFoundError,
} from '../../../../../shared/upstream.ts';
import { CACHE_POLICIES } from '../../../constants.ts';
import type { AppEnv } from '../../../env.ts';
import { badGateway, notFound } from '../../../utils/errors.ts';

const Summary = z.strictObject({
	artifact: Sha256Schema,
	metadata: PackageMetadataSchema,
	manifestHash: Sha256Schema,
});
const Output = z.object({
	schemaVersion: z.literal(1),
	id: z.string(),
	kind: z.enum(['static', 'variable']),
	artifact: Sha256Schema,
	profile: z.literal('web-1'),
	manifest: PackageOutputSchema,
});

// Exact npm versions pin immutable registry data even before promotion.
export async function readSummary(
	c: Context<AppEnv>,
	id: string,
	version: string,
	variable: boolean,
) {
	try {
		const descriptor = await fetchPackageDescriptor(id, version, variable);
		// Only the original v6 format explicitly exported both documents. Never
		// retry a broken registry reference against package files.
		if (
			!('fontsource' in descriptor) &&
			descriptor.exports?.['./metadata.json'] === './metadata.json' &&
			descriptor.exports?.['./manifest.json'] === './manifest.json'
		) {
			const base = `${UPSTREAM_URLS.jsdelivrNpm}/${descriptor.name}@${version}`;
			const metadata = PackageMetadataSchema.parse(
				await fetchCachedJson(`${base}/metadata.json`, 86400).catch(() => null),
			);
			if (metadata.id === id && metadata.variable === variable) {
				return { base, metadata };
			}
		}
		const hash = Sha256Schema.parse(descriptor.fontsource);
		const body = await (await c.env.FONTS.get(packageViewKey(hash)))?.text();
		if (body && sha256(body) === hash) {
			const view = Summary.parse(JSON.parse(body));
			if (view.metadata.id === id && view.metadata.variable === variable) {
				return view;
			}
		}
	} catch (error) {
		if (error instanceof UpstreamNotFoundError) {
			throw notFound(`Unable to resolve version "${version}"`);
		}
	}
	throw badGateway('Bad Gateway. Invalid or unavailable package metadata.');
}

async function readOutput(
	c: Context<AppEnv>,
	id: string,
	version: string,
	variable: boolean,
) {
	const view = await readSummary(c, id, version, variable);
	const { metadata } = view;
	const kind = variable ? 'variable' : 'static';
	try {
		let manifest: z.infer<typeof PackageOutputSchema>;
		if ('base' in view) {
			manifest = PackageOutputSchema.parse(
				await fetchCachedJson(`${view.base}/manifest.json`, 86400),
			);
		} else {
			const { artifact, manifestHash } = view;
			const object = await c.env.FONTS.get(
				`${preparedArtifactPrefix(id, kind, artifact)}/manifest.json`,
			);
			const output = Output.parse(await object?.json());
			manifest = output.manifest;
			if (
				output.id !== id ||
				output.kind !== kind ||
				output.artifact !== artifact ||
				sha256(JSON.stringify(manifest)) !== manifestHash
			) {
				throw new Error('Package view mismatch');
			}
		}
		if (matchesOutput(metadata, manifest, variable)) {
			return { id, kind, version, manifest, metadata };
		}
	} catch {
		throw badGateway('Bad Gateway. Package output manifest is unavailable.');
	}
	throw badGateway('Bad Gateway. Invalid package output manifest.');
}

export async function fetchPackageOutput(
	c: Context<AppEnv>,
	id: string,
	version: string | undefined,
	variable: boolean,
) {
	if (!version || !hasPackageManifest(version)) {
		return;
	}
	return (await readOutput(c, id, version, variable)).manifest;
}

export async function getPackageOutput(
	c: Context<AppEnv>,
	id: string,
	kind: 'static' | 'variable',
	version: string,
) {
	if (!hasPackageManifest(version)) {
		throw notFound('Package output manifests are available from version 6.');
	}
	return c.json(
		await readOutput(c, id, version, kind === 'variable'),
		200,
		CACHE_POLICIES.immutable,
	);
}
