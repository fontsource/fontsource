import { z } from 'zod';

import type { LegacyFontMetadata } from '../../../../shared/legacy/metadata.ts';
import {
	fetchCachedJson,
	UPSTREAM_URLS,
	UpstreamNotFoundError,
} from '../../../../shared/upstream.ts';
import { KV_KEYS } from '../../constants.ts';
import { VariableFontDetailSchema } from '../../schemas/metadata.ts';
import { badGateway, notFound } from '../../utils/errors.ts';
import type { ParsedFontTag } from '../font-tag.ts';

const LegacyPackage = z.object({
	id: z.string(),
	family: z.string().min(1),
	variable: z.union([z.literal(false), VariableFontDetailSchema.shape.axes]),
});

// Some static community packages overwrote the axes in the combined v5 catalog.
async function readLegacyAxes(id: string, version: string) {
	const missing = `Not Found. Variable metadata for ${id} not found.`;
	const metadata = await fetchCachedJson<unknown>(
		`${UPSTREAM_URLS.jsdelivrNpm}/@fontsource-variable/${id}@${version}/metadata.json`,
		86400,
	).catch((error) => {
		if (error instanceof UpstreamNotFoundError) {
			throw notFound(missing);
		}
		throw badGateway('Bad Gateway. Cannot read variable package metadata.');
	});
	const result = LegacyPackage.safeParse(metadata);
	if (!result.success || result.data.id !== id) {
		throw badGateway('Bad Gateway. Invalid variable package metadata.');
	}
	const { variable: axes } = result.data;
	if (!axes || !Object.keys(axes).length) {
		throw notFound(missing);
	}
	return axes;
}

export async function readLegacyMetadata(env: Env, tag: ParsedFontTag) {
	const historical = await env.METADATA.get<Record<string, LegacyFontMetadata>>(
		KV_KEYS.catalog,
		'json',
	);
	if (!historical) {
		throw badGateway('Bad Gateway. Legacy catalog is unavailable.');
	}
	const metadata = historical[tag.id];
	if (!metadata) {
		throw notFound('Not Found. Font does not exist.');
	}
	const axes = tag.isVariable
		? metadata.variable || (await readLegacyAxes(tag.id, tag.version))
		: undefined;
	return { metadata, axes };
}
