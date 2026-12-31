import {
	type FontCatalog,
	FontCatalogSchema,
	matchesCatalogSelection,
} from '@fontsource-utils/formats/catalog';
import { sha256 } from '@fontsource-utils/formats/content';
import {
	CatalogPackagesSchema,
	type PublishedPackages,
} from '@fontsource-utils/formats/published-packages';
import { Sha256Schema } from '@fontsource-utils/formats/views';
import type { Context } from 'hono';

import { KV_KEYS } from '../../constants.ts';
import type { AppEnv } from '../../env.ts';
import { badGateway } from '../../utils/errors.ts';

// Read versions and the catalog digest atomically, even when only one is needed.
export async function readPublication(env: Env) {
	const { value, metadata } = await env.METADATA.getWithMetadata<
		unknown,
		{ catalog: string; pairings?: string }
	>(KV_KEYS.publishedPackages, 'json');
	const result = CatalogPackagesSchema.safeParse(value);
	if (
		!result.success ||
		(metadata !== null && !Sha256Schema.safeParse(metadata.catalog).success)
	) {
		throw badGateway('Bad Gateway. Invalid publication index.');
	}
	return {
		packages: result.data,
		catalog: metadata?.catalog,
		pairings: metadata?.pairings,
	};
}

let cached: { hash: string; data: FontCatalog } | undefined;
async function readCatalog(c: Context<AppEnv>, hash: string) {
	if (cached?.hash === hash) {
		return cached.data;
	}
	const body = await (await c.env.REGISTRY.get(`views/sha256/${hash}`))?.text();
	if (!body || sha256(body) !== hash) {
		throw badGateway('Bad Gateway. Invalid published catalog.');
	}
	try {
		const data = FontCatalogSchema.parse(JSON.parse(body));
		cached = { hash, data };
		return data;
	} catch (cause) {
		throw badGateway('Bad Gateway. Invalid published catalog.', { cause });
	}
}

export async function getCatalog(c: Context<AppEnv>) {
	const { catalog: hash, packages } = await readPublication(c.env);
	if (!hash) {
		throw badGateway('Bad Gateway. Missing published catalog.');
	}
	const catalog = await readCatalog(c, hash);
	// The object digest alone cannot prove that KV still selects the same packages.
	if (!matchesCatalogSelection(catalog, packages)) {
		throw badGateway('Bad Gateway. Inconsistent published catalog.');
	}
	return catalog;
}

export const getPublishedPackages = (
	c: Context<AppEnv>,
): Promise<PublishedPackages> =>
	readPublication(c.env).then((selection) => selection.packages);

export async function getPublishedFont(c: Context<AppEnv>, id: string) {
	const catalog = await getCatalog(c);
	return Object.hasOwn(catalog, id) ? catalog[id] : undefined;
}
