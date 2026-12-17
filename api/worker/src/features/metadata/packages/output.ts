import {
	matchesOutput,
	PackageMetadataSchema,
} from '@fontsource-utils/registry/package-metadata';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';

import {
	fetchCachedJson,
	fetchPackageOutput,
	UPSTREAM_URLS,
} from '../../../../../shared/upstream.ts';
import { CACHE_POLICIES } from '../../../constants.ts';
import type { AppEnv } from '../../../env.ts';
import { badGateway, notFound } from '../../../utils/errors.ts';

// Saved sets need only the small package summary, not a CJK-sized face manifest.
export const readPackageMetadata = async (
	id: string,
	version: string,
	variable: boolean,
) => {
	const scope = variable ? '@fontsource-variable' : '@fontsource';
	const metadata = PackageMetadataSchema.parse(
		await fetchCachedJson<unknown>(
			`${UPSTREAM_URLS.jsdelivrNpm}/${scope}/${id}@${version}/metadata.json`,
			86400,
		),
	);
	if (metadata.id !== id || metadata.variable !== variable) {
		throw badGateway('Bad Gateway. Package identity mismatch.');
	}
	return metadata;
};

/** Reads an exact package directly; publication verification must not depend on the index it promotes. */
export const getPackageOutput = async (
	c: Context<AppEnv>,
	id: string,
	kind: 'static' | 'variable',
	version: string,
): Promise<Response> => {
	if (Number(version.split('.')[0]) < 6) {
		throw notFound('Package output manifests are available from version 6.');
	}
	const isVariable = kind === 'variable';
	const manifest = await fetchPackageOutput(id, version, isVariable);
	try {
		const metadata = await readPackageMetadata(id, version, isVariable);
		if (!matchesOutput(metadata, manifest, isVariable)) {
			throw badGateway(
				'Bad Gateway. Package output does not match its metadata or scope.',
			);
		}
		return c.json(
			{ id, kind, version, manifest, metadata },
			200,
			CACHE_POLICIES.immutable,
		);
	} catch (error) {
		if (error instanceof HTTPException) {
			throw error;
		}
		throw badGateway('Bad Gateway. Invalid or unavailable package metadata.');
	}
};
