import type { UrlResolver } from '@fontsource-utils/core/css';
import { packageName as scopedName } from '@fontsource-utils/formats/package-name';

export const sourceUrl = (sha256: string) =>
	`https://api.fontsource.org/v1/sources/${sha256}`;

export const websitePreviewHref = (id: string, variable = false) =>
	`/resources/preview/${encodeURIComponent(id)}/${variable ? 'variable' : 'static'}`;

export const fontPackageName = (id: string, variable: boolean) =>
	scopedName(id, variable ? 'variable' : 'static');

export const packageStylesheet = (packageName: string, version: string) =>
	`https://cdn.jsdelivr.net/npm/${packageName}@${version}/index.css`;

export const jsDelivrResolver = (
	fontId: string,
	variable: boolean,
	version: string,
): UrlResolver => {
	const prefix = `${fontId}-`;
	const packageId = `${fontId}${variable ? ':vf' : ''}@${version}`;
	const baseUrl = `https://cdn.jsdelivr.net/fontsource/fonts/${packageId}`;

	return ({ source }) => {
		// Strip the font id prefix from filename for our CDN endpoints.
		const filename = source.filename.startsWith(prefix)
			? source.filename.slice(prefix.length)
			: source.filename;

		return `${baseUrl}/${filename}`;
	};
};
