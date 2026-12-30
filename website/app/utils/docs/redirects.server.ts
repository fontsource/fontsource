import { redirect } from 'react-router';

import { cacheHeaders } from '../cache';

// Keep bookmarks and Markdown links to retired documentation pages working.
const movedPages = new Map([
	['getting-started/migrate-v5', '/docs/getting-started/migrate-v6'],
	[
		'api/reference/legacyFontFileRedirect',
		'/docs/api/reference/getBinaryAsset',
	],
	['api/reference/getFontOpenGraphImage', '/docs/api/introduction'],
	['api/reference/getRegistryRevision', '/docs/api/registry'],
	['api/reference/getRegistryFamily', '/docs/api/reference/getFamily'],
	['api/reference/listRegistryFamilies', '/docs/api/reference/listFamilies'],
	['api/reference/getRegistrySubset', '/docs/api/reference/getSubset'],
	['api/reference/listRegistryFamilySources', '/docs/api/reference/getFamily'],
	['api/reference/getRegistryTaxonomy', '/docs/api/reference/getTaxonomy'],
	[
		'api/reference/getRegistryFamilySymbols',
		'/docs/api/reference/getFamilySymbols',
	],
	['api/reference/listRegistryLanguages', '/docs/api/reference/listLanguages'],
	['api/reference/listRegistrySubsets', '/docs/api/reference/listSubsets'],
	['api/reference/listRegistryAxes', '/docs/api/reference/listAxes'],
	['api/reference/getRegistrySource', '/docs/api/reference/getSource'],
	[
		'api/reference/downloadRegistrySource',
		'/docs/api/reference/downloadSource',
	],
	[
		'api/reference/getRegistrySourcePreview',
		'/docs/api/reference/getSourcePreview',
	],
	[
		'api/reference/getRegistrySourceCapabilities',
		'/docs/api/reference/getSourceCapabilities',
	],
	['api/reference/getPreparedArtifact', '/docs/api/font-id'],
	['api/reference/getPreparedArtifactFile', '/docs/api/reference/getCssFile'],
	[
		'api/reference/getPreparedArtifactFont',
		'/docs/api/reference/getBinaryAsset',
	],
	['api/fonts', '/docs/api/reference/listFonts'],
	['api/fontlist', '/docs/api/reference/listFontValues'],
	['api/variable', '/docs/api/reference/getVariableFont'],
	['api/axis-registry', '/docs/api/reference/listAxisRegistry'],
	['api/version', '/docs/api/reference/getFontVersions'],
	['api/stats', '/docs/api/reference/listStats'],
	['api/assets', '/docs/api/font-id'],
]);

const sectionRedirects = new Map([
	['getting-started', '/docs/getting-started/introduction'],
	['api', '/docs/api/introduction'],
]);

const permanentRedirects = new Map([
	['guides/laravel', 'https://laravel.com/docs/13.x/vite#font-providers'],
	['guides/nuxt', 'https://fonts.nuxt.com/get-started/providers#npm'],
	[
		'guides/vuetify',
		'https://vuetifyjs.com/en/getting-started/installation/#fonts',
	],
]);

export function docsRedirect(route: string, format: 'html' | 'markdown') {
	const moved = movedPages.get(route);
	if (format === 'markdown') {
		return moved
			? redirect(`${moved}.md`, { status: 301, headers: cacheHeaders.stable })
			: null;
	}

	const permanent = moved ?? permanentRedirects.get(route);
	const target = permanent ?? sectionRedirects.get(route);
	return target
		? redirect(target, {
				status: permanent ? 301 : 302,
				headers: cacheHeaders.stable,
			})
		: null;
}
