import type {
	FontCatalog,
	SourceFontMetadata,
} from '@fontsource-utils/registry/legacy-catalog';
import { getMetadataSubsetKeys } from '@fontsource-utils/registry/legacy-catalog';

import { UPSTREAM_URLS } from '../../constants.ts';
import type {
	FontDetail,
	FontFilterQueryKey,
	FontListItem,
	FontListQueryKey,
	VariableCatalog,
} from '../../schemas/metadata.ts';

const buildFontListItem = (metadata: SourceFontMetadata): FontListItem => ({
	id: metadata.id,
	family: metadata.family,
	subsets: metadata.subsets,
	weights: metadata.weights,
	styles: metadata.styles,
	defSubset: metadata.defSubset,
	variable: Boolean(metadata.variable),
	lastModified: metadata.lastModified,
	category: metadata.category,
	license: metadata.license.type,
	type: metadata.type,
});

/** Builds the full font detail response, including its nested variant map. */
export const buildFontDetail = (
	metadata: SourceFontMetadata,
	published?: { version: string; files: ReadonlySet<string> },
): FontDetail => {
	const variants: FontDetail['variants'] = {};

	if (published) {
		// v5 has no manifest. Its independent facets cannot establish that a face exists.
		const subsets = new Set(getMetadataSubsetKeys(metadata));
		for (const file of published.files) {
			const match = /^(.+)-([1-9]\d*)-(normal|italic)\.woff2$/.exec(file);
			if (!match) {
				continue;
			}
			const [, subset, weight, style] = match;
			if (
				!subsets.has(subset) ||
				!metadata.weights.includes(Number(weight)) ||
				!metadata.styles.some((value) => value === style)
			) {
				continue;
			}
			const base = `${UPSTREAM_URLS.publicCdn}/fonts/${metadata.id}@${published.version}`;
			const stem = file.slice(0, -'.woff2'.length);
			// The documented v1 variant includes both published web formats.
			if (!published.files.has(`${stem}.woff`)) {
				continue;
			}
			variants[weight] ??= {};
			variants[weight][style] ??= {};
			variants[weight][style][subset] = {
				url: {
					woff2: `${base}/${file}`,
					woff: `${base}/${stem}.woff`,
					ttf: `${base}/${stem}.ttf`,
				},
			};
		}
	}

	return {
		...buildFontListItem(metadata),
		version: metadata.version,
		source: metadata.source,
		...(metadata.npmVersion ? { npmVersion: metadata.npmVersion } : {}),
		unicodeRange: metadata.unicodeRange,
		variants,
	};
};

/** Flattens the full catalog into an array of summary items for the list endpoint. */
export const buildFontIndex = (catalog: FontCatalog): FontListItem[] =>
	Object.values(catalog).map(buildFontListItem);

/**
 * Applies the legacy `/v1/fonts` filter semantics to the flattened index.
 */
export const filterFontIndex = (
	items: readonly FontListItem[],
	key: FontFilterQueryKey,
	rawValue: string,
): FontListItem[] =>
	items.filter((item) => {
		if (!rawValue) {
			return true;
		}

		const values = rawValue.split(',');
		switch (key) {
			case 'subsets':
				return item.subsets.some((value) => values.includes(value));
			case 'styles':
				return item.styles.some((value) => values.includes(value));
			case 'weights':
				return values.some((value) => item.weights.includes(Number(value)));
			case 'variable':
				return values.includes(String(item.variable));
			default:
				return values.includes(String(item[key]));
		}
	});

/**
 * Projects one field from the catalog into a flat record keyed by font ID.
 *
 * This is the legacy `/fontlist` response shape: a single field across every
 * family so clients can build lookup tables without fetching the full catalog.
 */
export const buildFontlist = (
	catalog: FontCatalog,
	key: FontListQueryKey = 'type',
): Record<string, string | string[] | number[] | boolean> => {
	const list: Record<string, string | string[] | number[] | boolean> = {};

	for (const metadata of Object.values(catalog)) {
		list[metadata.id] =
			key === 'variable'
				? Boolean(metadata.variable)
				: (metadata[key] as string | string[] | number[]);
	}

	return list;
};

/** Filters the catalog down to variable-only families with their axis definitions. */
export const buildVariableIndex = (catalog: FontCatalog): VariableCatalog =>
	Object.values(catalog).reduce<VariableCatalog>((accumulator, metadata) => {
		if (metadata.variable) {
			accumulator[metadata.id] = {
				family: metadata.family,
				axes: metadata.variable,
			};
		}

		return accumulator;
	}, {});
