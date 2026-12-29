import {
	catalogStyle,
	type FontCatalog,
	type PublishedFamily,
} from '@fontsource-utils/formats/catalog';
import type { PackageOutputManifest } from '@fontsource-utils/formats/package-output';

import { fontFileUrl } from '../../../../../shared/font-files.ts';
import type {
	FontDetail,
	FontFilterQueryKey,
	FontListItem,
	FontListQueryKey,
} from '../../../schemas/metadata.ts';

const buildFontListItem = (metadata: PublishedFamily): FontListItem => ({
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

// v1 can express one static file per weight/style/subset. Never point a
// client at just one slice of a face; the manifest describes those in full.
export function buildFontDetail(
	font: PublishedFamily,
	manifest?: PackageOutputManifest,
): FontDetail {
	const variants: FontDetail['variants'] = Object.create(null);
	const version = font.packages.static;
	if (manifest && version) {
		const unique = new Map<
			string,
			PackageOutputManifest['faces'][number] | undefined
		>();
		for (const face of manifest.faces) {
			if (face.sliceIndex !== 0) {
				continue;
			}
			const key = JSON.stringify([
				face.weight,
				catalogStyle(face.style),
				face.subset,
			]);
			unique.set(key, unique.has(key) ? undefined : face);
		}
		for (const face of unique.values()) {
			if (!face) {
				continue;
			}
			const { weight, subset, sources } = face;
			const style = catalogStyle(face.style);
			variants[weight] ??= {};
			variants[weight][style] ??= Object.create(null);
			variants[weight][style][subset] = {
				url: {
					woff2: fontFileUrl(font.id, version, sources[0].filename),
				},
			};
		}
	}
	return {
		...buildFontListItem(font),
		packages: font.packages,
		version: font.version,
		source: font.source,
		npmVersion: font.npmVersion,
		unicodeRange: font.unicodeRange,
		variants,
	};
}

export const buildFontIndex = (catalog: FontCatalog) =>
	Object.values(catalog).map(buildFontListItem);

export function filterFontIndex(
	items: FontListItem[],
	key: FontFilterQueryKey,
	rawValue: string,
) {
	if (!rawValue) {
		return items;
	}
	const values = rawValue.split(',');
	switch (key) {
		case 'subsets':
		case 'styles':
			return items.filter((item) =>
				item[key].some((value) => values.includes(value)),
			);
		case 'weights': {
			const weights = values.map(Number);
			return items.filter((item) =>
				weights.some((weight) => item.weights.includes(weight)),
			);
		}
		default:
			return items.filter((item) => values.includes(String(item[key])));
	}
}

// /fontlist projects a single field across all families.
export const buildFontlist = (
	catalog: FontCatalog,
	key: FontListQueryKey = 'type',
) =>
	Object.fromEntries(
		Object.values(catalog).map((font) => [
			font.id,
			key === 'variable' ? Boolean(font.variable) : font[key],
		]),
	);
