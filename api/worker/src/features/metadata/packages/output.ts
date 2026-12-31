import { publishedFiles } from '@fontsource-utils/artifacts';
import { sha256 } from '@fontsource-utils/formats/content';
import {
	matchesOutput,
	PackageMetadataSchema,
} from '@fontsource-utils/formats/package-metadata';
import { PackageOutputSchema } from '@fontsource-utils/formats/package-output';
import {
	packageViewKey,
	preparedArtifactPrefix,
} from '@fontsource-utils/formats/prepared-artifacts';
import {
	PackageKindSchema,
	PackageViewSchema,
} from '@fontsource-utils/formats/publication';
import { hasPackageManifest } from '@fontsource-utils/formats/versions';
import { Sha256Schema } from '@fontsource-utils/formats/views';
import { safeErrorType } from '@fontsource-utils/telemetry';
import { logger } from '@fontsource-utils/telemetry/logger';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import {
	fetchCachedJson,
	fetchPackageDescriptor,
	PackageIdentityError,
	UPSTREAM_URLS,
	UpstreamNotFoundError,
} from '../../../../../shared/upstream.ts';
import { CACHE_POLICIES } from '../../../constants.ts';
import type { AppEnv } from '../../../env.ts';
import { badGateway, GatewayError, notFound } from '../../../utils/errors.ts';

const Output = z.object({
	schemaVersion: z.literal(1),
	id: z.string(),
	kind: PackageKindSchema,
	artifact: Sha256Schema,
	profile: z.literal('web-1'),
	files: z.unknown().optional(),
	manifest: PackageOutputSchema,
});

class InvalidPackageOutput extends GatewayError {}

function packageFailure(
	id: string,
	version: string,
	variable: boolean,
	stage: string,
	message: string,
	error?: unknown,
) {
	const invalid =
		!error ||
		error instanceof PackageIdentityError ||
		error instanceof z.ZodError ||
		error instanceof SyntaxError;
	logger.warn('Could not verify published package', {
		operation: 'packages.output',
		fontId: id,
		kind: variable ? 'variable' : 'static',
		version,
		stage,
		reason:
			error instanceof z.ZodError
				? 'schema'
				: invalid
					? 'mismatch'
					: safeErrorType(error),
		upstreamStatus:
			error instanceof HTTPException && typeof error.cause === 'number'
				? error.cause
				: undefined,
	});
	return invalid
		? new InvalidPackageOutput(502, { message })
		: badGateway(message);
}

// Exact npm versions pin immutable registry data even before promotion.
export async function readSummary(
	bucket: R2Bucket,
	id: string,
	version: string,
	variable: boolean,
) {
	const message = 'Bad Gateway. Invalid or unavailable package metadata.';
	let stage = 'npm-descriptor';
	try {
		const descriptor = await fetchPackageDescriptor(id, version, variable);
		// Only the original v6 format explicitly exported both documents. Never
		// retry a broken registry reference against package files.
		if (
			!('fontsource' in descriptor) &&
			descriptor.exports?.['./metadata.json'] === './metadata.json' &&
			descriptor.exports?.['./manifest.json'] === './manifest.json'
		) {
			stage = 'legacy-metadata';
			const base = `${UPSTREAM_URLS.jsdelivrNpm}/${descriptor.name}@${version}`;
			const metadata = PackageMetadataSchema.parse(
				await fetchCachedJson(`${base}/metadata.json`, 86400),
			);
			if (metadata.id === id && metadata.variable === variable) {
				return { base, metadata };
			}
		}
		const hash = Sha256Schema.parse(descriptor.fontsource);
		stage = 'package-view';
		const body = await (await bucket.get(packageViewKey(hash)))?.text();
		if (body === undefined) {
			throw new Error('Missing package view');
		}
		if (sha256(body) === hash) {
			const view = PackageViewSchema.parse(JSON.parse(body));
			if (view.metadata.id === id && view.metadata.variable === variable) {
				return view;
			}
		}
	} catch (error) {
		if (stage === 'npm-descriptor' && error instanceof UpstreamNotFoundError) {
			throw notFound(`Unable to resolve version "${version}"`);
		}
		throw packageFailure(id, version, variable, stage, message, error);
	}
	throw packageFailure(id, version, variable, stage, message);
}

async function readOutput(
	bucket: R2Bucket,
	id: string,
	version: string,
	variable: boolean,
) {
	const view = await readSummary(bucket, id, version, variable);
	const { metadata } = view;
	const kind = variable ? 'variable' : 'static';
	try {
		let manifest: z.infer<typeof PackageOutputSchema>;
		let getFiles: (() => ReturnType<typeof publishedFiles>) | undefined;
		if ('base' in view) {
			manifest = PackageOutputSchema.parse(
				await fetchCachedJson(`${view.base}/manifest.json`, 86400),
			);
		} else {
			const { artifact, manifestHash } = view;
			const object = await bucket.get(
				`${preparedArtifactPrefix(id, kind, artifact)}/manifest.json`,
			);
			if (!object) {
				throw new Error('Missing package manifest');
			}
			const output = Output.parse(await object.json());
			manifest = output.manifest;
			if (
				output.id !== id ||
				output.kind !== kind ||
				output.artifact !== artifact ||
				sha256(JSON.stringify(manifest)) !== manifestHash
			) {
				throw new PackageIdentityError('Package view mismatch');
			}
			// Historical package summaries without inventories still use npm.
			if (output.files !== undefined) {
				getFiles = () => {
					try {
						return publishedFiles(output, output.files);
					} catch (cause) {
						throw badGateway('Bad Gateway. Invalid published file inventory.', {
							cause,
						});
					}
				};
			}
		}
		if (matchesOutput(metadata, manifest, variable)) {
			return { output: { id, kind, version, manifest, metadata }, getFiles };
		}
	} catch (error) {
		throw packageFailure(
			id,
			version,
			variable,
			'manifest',
			'Bad Gateway. Package output manifest is unavailable.',
			error,
		);
	}
	throw packageFailure(
		id,
		version,
		variable,
		'manifest',
		'Bad Gateway. Invalid package output manifest.',
	);
}

export async function fetchPackageAssets(
	bucket: R2Bucket,
	id: string,
	version: string | undefined,
	variable: boolean,
) {
	if (!version || !hasPackageManifest(version)) {
		return;
	}
	return readOutput(bucket, id, version, variable);
}

export async function fetchPackageOutput(
	c: Context<AppEnv>,
	id: string,
	version: string | undefined,
	variable: boolean,
) {
	return (await fetchPackageAssets(c.env.FONTS, id, version, variable))?.output
		.manifest;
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
	try {
		return c.json(
			(await readOutput(c.env.FONTS, id, version, kind === 'variable')).output,
			200,
			CACHE_POLICIES.immutable,
		);
	} catch (error) {
		if (error instanceof GatewayError) {
			c.header(
				'X-Fontsource-Package-Error',
				error instanceof InvalidPackageOutput ? 'invalid' : 'unavailable',
			);
		}
		throw error;
	}
}
