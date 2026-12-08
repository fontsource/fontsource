import type { UrlResolver } from '@fontsource-utils/core/css';

export const websitePreviewHref = (id: string, variable = false) =>
	`/resources/preview/${encodeURIComponent(id)}/${variable ? 'variable' : 'static'}`;

export const getJsDelivrPackageUrl = (
	packageName: string,
	version: string,
	path: string,
) => `https://cdn.jsdelivr.net/npm/${packageName}@${version}/${path}`;

export const jsDelivrResolver = (
	fontId: string,
	variable = false,
	version = 'latest',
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
