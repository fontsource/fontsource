import { UPSTREAM_URLS } from './upstream.ts';

// The CDN tag already identifies the family; npm filenames repeat its ID.
export const getPublicFilename = (id: string, filename: string): string => {
	const prefix = `${id}-`;
	return filename.startsWith(prefix) ? filename.slice(prefix.length) : filename;
};

export function fontFileUrl(
	id: string,
	version: string,
	filename: string,
	variable = false,
) {
	const tag = variable ? `${id}:vf` : id;
	return `${UPSTREAM_URLS.publicCdn}/fonts/${tag}@${version}/${getPublicFilename(id, filename)}`;
}
