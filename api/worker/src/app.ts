import { logger } from '@fontsource-utils/telemetry/logger';
import { fromHono } from 'chanfana';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { etag, RETAINED_304_HEADERS } from 'hono/etag';
import { HTTPException } from 'hono/http-exception';
import { routePath } from 'hono/route';

import { CACHE_POLICIES } from './constants.ts';
import { ReportedBuildFailure } from './container/client.ts';
import type { AppEnv } from './env.ts';
import {
	GetFontRoute,
	GetFontStatsRoute,
	GetFontVersionsRoute,
	GetStatsBadgeRoute,
	GetVariableFontRoute,
	ListAxisRegistryRoute,
	ListFontsRoute,
	ListFontValuesRoute,
	ListStatsRoute,
	ListVariableFontsRoute,
	ResolveFontPackagesRoute,
} from './routes/api.ts';
import {
	GetPreparedArtifactFileRoute,
	GetPreparedArtifactFontRoute,
	GetPreparedArtifactRoute,
} from './routes/artifacts.ts';
import { GetBinaryAssetRoute, GetCssFileRoute } from './routes/cdn.ts';
import {
	DownloadFontRoute,
	LegacyFontFileRedirectRoute,
} from './routes/compat.ts';
import { GetFontOpenGraphRoute } from './routes/open-graph.ts';
import {
	GetPackageOutputRoute,
	ListPublishedPackagesRoute,
} from './routes/packages.ts';
import {
	DownloadRegistrySourceRoute,
	GetRegistryFamilyRoute,
	GetRegistryFamilySymbolsRoute,
	GetRegistryRevisionRoute,
	GetRegistrySourceCapabilitiesRoute,
	GetRegistrySourcePreviewRoute,
	GetRegistrySourceRoute,
	GetRegistrySubsetRoute,
	GetRegistryTaxonomyRoute,
	ListRegistryAxesRoute,
	ListRegistryFamiliesRoute,
	ListRegistryFamilySourcesRoute,
	ListRegistryLanguagesRoute,
	ListRegistrySubsetsRoute,
} from './routes/registry.ts';
import {
	DEFAULT_NOT_FOUND_MESSAGE,
	GatewayError,
	toErrorResponse,
} from './utils/errors.ts';

const app = new Hono<AppEnv>();

app.use('*', cors({ exposeHeaders: ['X-Registry-Revision'] }));

app.use('*', async (c, next) => {
	await next();

	if (c.req.path.startsWith('/v1/')) {
		c.res.headers.set('X-Robots-Tag', 'noindex');
	}

	const policy =
		c.res.status === 404
			? CACHE_POLICIES.notFound
			: c.res.status === 301 || c.res.status === 302 || c.res.status === 308
				? CACHE_POLICIES.redirect
				: c.res.status >= 400
					? CACHE_POLICIES.noStore
					: c.res.headers.has('Cache-Control')
						? undefined
						: CACHE_POLICIES.metadata;

	if (policy) {
		for (const [name, value] of Object.entries(policy)) {
			c.res.headers.set(name, value);
		}
	}
});

// Registered on the Hono app before chanfana so that route classes don't need
// to carry middleware in their registration call (chanfana's typed `.get()`
// only accepts two arguments: path + endpoint class).

const apiEtag = etag({
	retainedHeaders: [
		'cdn-cache-control',
		'cloudflare-cdn-cache-control',
		'content-type',
		'last-modified',
		'x-registry-revision',
		...RETAINED_304_HEADERS,
	],
});

const websiteApiCatalogUrl = 'https://fontsource.org/.well-known/api-catalog';

app.get('/.well-known/api-catalog', (c) => {
	c.header('Link', `<${websiteApiCatalogUrl}>; rel="api-catalog"`);
	return c.redirect(websiteApiCatalogUrl, 308);
});

for (const path of [
	'/fontlist',
	'/v1/fonts',
	'/v1/fonts/:id',
	'/v1/variable',
	'/v1/variable/:id',
	'/v1/axis-registry',
	'/v1/stats',
	'/v1/stats/badge/:metric',
	'/v1/stats/:id',
	'/v1/version/:id',
] as const) {
	app.use(path, apiEtag);
}

app.use('/css/*', apiEtag);
app.use('/v1/packages', apiEtag);
app.use('/v1/packages/*', apiEtag);
app.use('/v1/registry/families/:id/artifacts/:kind', apiEtag);
app.use('/v1/registry/families/:id/sources', apiEtag);
app.use('/og/fonts/*', apiEtag);

const openapi = fromHono(app, {
	docs_url: '/docs',
	openapi_url: '/openapi.json',
	redoc_url: null,
	openapiVersion: '3.1',
	generateOperationIds: true,
	raiseUnknownParameters: false,
	schema: {
		info: {
			title: 'Fontsource API',
			version: '1.0.0',
			description:
				'The Fontsource API provides font metadata, package versions, stylesheets and font files. See the [API documentation](https://fontsource.org/docs/api/introduction) for guides and examples.',
			contact: {
				name: 'Fontsource',
				url: 'https://fontsource.org',
			},
			license: {
				name: 'MIT',
				url: 'https://github.com/fontsource/fontsource/blob/main/LICENSE',
			},
		},
		servers: [
			{
				url: '/',
				description: 'Current deployment',
			},
			{
				url: 'https://api.fontsource.org',
				description: 'Production',
			},
		],
		tags: [
			{
				name: 'Metadata',
				description:
					'Font catalog, variable metadata, axis registry, statistics, and version information.',
			},
			{
				name: 'Registry',
				description:
					'Source metadata, discovery taxonomy, languages, Unicode subsets, variable axes, and archived source fonts.',
			},
			{
				name: 'CDN',
				description: 'Binary font assets and generated CSS stylesheets.',
			},
			{
				name: 'Downloads',
				description: 'Pre-built font download packages.',
			},
			{
				name: 'Compatibility',
				description: 'Legacy redirect endpoints for backward compatibility.',
			},
			{
				name: 'Open Graph',
				description: 'Dynamic social preview images for font family pages.',
			},
		],
	},
});

openapi.get('/v1/packages', ListPublishedPackagesRoute);
openapi.get('/v1/packages/:id/:kind/:version', GetPackageOutputRoute);

openapi.get('/fontlist', ListFontValuesRoute);
openapi.get('/v1/fonts', ListFontsRoute);
openapi.get('/v1/fonts/:id', GetFontRoute);
openapi.post('/v1/font-packages', ResolveFontPackagesRoute);
openapi.get('/v1/variable', ListVariableFontsRoute);
openapi.get('/v1/variable/:id', GetVariableFontRoute);
openapi.get('/v1/axis-registry', ListAxisRegistryRoute);
openapi.get('/v1/stats', ListStatsRoute);
openapi.get('/v1/stats/badge/:metric', GetStatsBadgeRoute);
openapi.get('/v1/stats/:id', GetFontStatsRoute);
openapi.get('/v1/version/:id', GetFontVersionsRoute);
openapi.get('/og/fonts/:id', GetFontOpenGraphRoute);

openapi.get('/v1/registry/revision', GetRegistryRevisionRoute);
openapi.get('/v1/registry/taxonomy', GetRegistryTaxonomyRoute);
openapi.get('/v1/registry/families', ListRegistryFamiliesRoute);
openapi.get('/v1/registry/families/:id', GetRegistryFamilyRoute);
openapi.get(
	'/v1/registry/families/:id/artifacts/:kind',
	GetPreparedArtifactRoute,
);
openapi.get(
	'/v1/registry/families/:id/artifacts/:kind/:artifact/:file',
	GetPreparedArtifactFileRoute,
);
openapi.get(
	'/v1/registry/families/:id/artifacts/:kind/:artifact/files/:file',
	GetPreparedArtifactFontRoute,
);
openapi.get(
	'/v1/registry/families/:id/sources',
	ListRegistryFamilySourcesRoute,
);
openapi.get('/v1/registry/families/:id/symbols', GetRegistryFamilySymbolsRoute);
openapi.get('/v1/registry/languages', ListRegistryLanguagesRoute);
openapi.get('/v1/registry/subsets', ListRegistrySubsetsRoute);
openapi.get('/v1/registry/subsets/:id', GetRegistrySubsetRoute);
openapi.get('/v1/registry/axes', ListRegistryAxesRoute);
openapi.get('/v1/registry/sources/:sha256', GetRegistrySourceRoute);
openapi.get(
	'/v1/registry/sources/:sha256/download',
	DownloadRegistrySourceRoute,
);
openapi.get(
	'/v1/registry/sources/:sha256/preview/:file',
	GetRegistrySourcePreviewRoute,
);
openapi.get(
	'/v1/registry/sources/:sha256/capabilities',
	GetRegistrySourceCapabilitiesRoute,
);

openapi.get('/fonts/:tag/:file', GetBinaryAssetRoute);
openapi.get('/css/:tag/:file', GetCssFileRoute);

openapi.get('/v1/download/:id', DownloadFontRoute);
openapi.get('/v1/fonts/:id/:file', LegacyFontFileRedirectRoute);

app.notFound((c) =>
	c.json(
		{
			status: 404,
			error: DEFAULT_NOT_FOUND_MESSAGE,
		},
		404,
	),
);

app.onError((error, c) => {
	const status = error instanceof HTTPException ? error.status : 500;
	if (
		status >= 500 &&
		!c.req.raw.signal.aborted &&
		!(error instanceof ReportedBuildFailure)
	) {
		logger.error(error, {
			operation: 'http.request',
			method: c.req.method,
			route: routePath(c, -1),
			status,
			reason: error instanceof GatewayError ? error.message : undefined,
		});
	}
	return toErrorResponse(c, error);
});

export { app, openapi };
