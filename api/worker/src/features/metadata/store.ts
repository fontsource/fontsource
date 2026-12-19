import { sha256 } from '@fontsource-utils/registry/content';
import {
	buildVariableIndex,
	type FontCatalog,
	type SourceFontMetadata,
} from '@fontsource-utils/registry/legacy-catalog';
import {
	type PublishedPackages,
	PublishedPackagesSchema,
} from '@fontsource-utils/registry/published-packages';
import { Sha256Schema } from '@fontsource-utils/registry/views';
import type { Context } from 'hono';

import { fetchPackageVersions } from '../../../../shared/upstream.ts';
import { KV_CACHE_TTLS, KV_KEYS } from '../../constants.ts';
import type { AppEnv } from '../../env.ts';
import type {
	FontListQueryKey,
	VariableCatalog,
	VersionResponse,
} from '../../schemas/metadata.ts';
import { badGateway } from '../../utils/errors.ts';
import { sortPublishedVersionsDesc } from '../font-tag.ts';
import { buildFontIndex, buildFontlist } from './catalog-views.ts';

export const buildVersionResponse = (
	staticVersions: readonly string[],
	variableVersions?: readonly string[],
): VersionResponse => {
	const sortedStatic = sortPublishedVersionsDesc(staticVersions);
	const sortedVariable = variableVersions
		? sortPublishedVersionsDesc(variableVersions)
		: undefined;

	return {
		latest: sortedStatic[0] ?? '',
		static: sortedStatic,
		...(sortedVariable && sortedVariable.length > 0
			? {
					latestVariable: sortedVariable[0],
					variable: sortedVariable,
				}
			: {}),
	};
};

// The KV value and its metadata are one selection. Old deployments read just
// the versions; the new reader never mixes those with another catalog.
export async function readPublication(env: Env) {
	const { value, metadata } = await env.METADATA.getWithMetadata<
		unknown,
		{ catalog: string }
	>(KV_KEYS.publishedPackages, 'json');
	const result = PublishedPackagesSchema.safeParse(value);
	if (
		!result.success ||
		(metadata !== null && !Sha256Schema.safeParse(metadata.catalog).success)
	) {
		throw badGateway('Bad Gateway. Invalid publication index.');
	}
	return { packages: result.data, catalog: metadata?.catalog };
}

export async function legacyCatalog(env: Env) {
	const legacy = await env.METADATA.get<FontCatalog>(KV_KEYS.catalog, 'json');
	if (!legacy) {
		throw badGateway('Bad Gateway. Legacy catalog is unavailable.');
	}
	return legacy;
}

type Publication = Awaited<ReturnType<typeof readPublication>>;
let cached: { hash: string; data: FontCatalog } | undefined;
async function getCatalog(c: Context<AppEnv>, selection?: Publication) {
	const { catalog: hash, packages } =
		selection ?? (await readPublication(c.env));
	// Before the first coordinated refresh, KV contains only the v5 catalog.
	if (!hash) {
		if (
			sha256(JSON.stringify(packages)) !==
			'2deaa865e0caf05b5acf4a95416313f64dd9c4ae8b917e79501fc14c9b0e8da5'
		) {
			throw badGateway('Bad Gateway. Missing published catalog.');
		}
		return legacyCatalog(c.env);
	}
	if (cached?.hash === hash) {
		return cached.data;
	}
	const body = await (await c.env.REGISTRY.get(`views/sha256/${hash}`))?.text();
	if (!body || sha256(body) !== hash) {
		throw badGateway('Bad Gateway. Invalid published catalog.');
	}
	const data: FontCatalog = JSON.parse(body);
	cached = { hash, data };
	return data;
}

/**
 * Returns the flattened catalog view used by filter endpoints.
 */
export const getFontIndex = (
	c: Context<AppEnv>,
): Promise<ReturnType<typeof buildFontIndex>> =>
	getCatalog(c).then(buildFontIndex);

/**
 * Returns one projected `/fontlist` view.
 */
export const getFontlist = (
	c: Context<AppEnv>,
	key: FontListQueryKey,
): Promise<ReturnType<typeof buildFontlist>> =>
	getCatalog(c).then((catalog) => buildFontlist(catalog, key));

/**
 * Returns the variable-only view derived from the catalog.
 */
export const getVariableCatalog = (
	c: Context<AppEnv>,
	selection?: Publication,
): Promise<VariableCatalog> =>
	getCatalog(c, selection).then(buildVariableIndex);

/**
 * Returns the version payload for one family directly from jsDelivr metadata.
 */
export const getVersions = async (id: string): Promise<VersionResponse> => {
	const [staticVersions, variableVersions] = await Promise.all([
		getPublishedVersions(id, false),
		getPublishedVersions(id, true),
	]);

	return buildVersionResponse(staticVersions, variableVersions);
};

export const getPublishedVersions = async (
	id: string,
	isVariable: boolean,
): Promise<string[]> =>
	fetchPackageVersions(id, KV_CACHE_TTLS.versions, isVariable);

/**
 * Reads one family directly from the catalog map.
 */
export const getFontById = async (
	c: Context<AppEnv>,
	id: string,
): Promise<SourceFontMetadata | undefined> => {
	return (await legacyCatalog(c.env))[id];
};

export const getPublishedPackages = (
	c: Context<AppEnv>,
): Promise<PublishedPackages> =>
	readPublication(c.env).then((selection) => selection.packages);
export const getPublishedFont = async (c: Context<AppEnv>, id: string) =>
	(await getCatalog(c))[id];
