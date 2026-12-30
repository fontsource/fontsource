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
	getRegistryView,
	getSource,
	getSourcePreview,
} from './features/registry/handler.ts';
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
	GetRegistryFamilyRoute,
	GetRegistryRevisionRoute,
	GetRegistrySubsetRoute,
	ListRegistryFamiliesRoute,
} from './routes/registry.ts';
import {
	DownloadSourceRoute,
	GetFamilyRoute,
	GetFamilySymbolsRoute,
	GetSourceCapabilitiesRoute,
	GetSourcePreviewRoute,
	GetSourceRoute,
	GetSubsetRoute,
	GetTaxonomyRoute,
	ListAxesRoute,
	ListFamiliesRoute,
	ListLanguagesRoute,
	ListSubsetsRoute,
} from './routes/resources.ts';
import {
	DEFAULT_NOT_FOUND_MESSAGE,
	GatewayError,
	toErrorResponse,
} from './utils/errors.ts';

const app = new Hono<AppEnv>();

// Preserve the existing CORS contract outside the new resource routes.
const resourceCors = cors({ exposeHeaders: ['ETag'] });
const existingCors = cors({ exposeHeaders: ['X-Registry-Revision'] });
app.use('*', (c, next) =>
	/^\/v1\/(families|sources|taxonomy|languages|axes|subsets)(\/|$)/.test(
		c.req.path,
	)
		? resourceCors(c, next)
		: existingCors(c, next),
);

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
app.use('/v1/families/:id', apiEtag);

// Remove these aliases after the previous website and its cached reference pages have drained.
for (const name of ['axes', 'languages', 'subsets', 'taxonomy']) {
	app.get(`/v1/registry/${name}`, (c) => getRegistryView(c, `${name}.json`));
}
app.get('/v1/registry/sources/:sha256{[0-9a-f]{64}}/download', (c) =>
	getSource(c, c.req.param('sha256'), true),
);
// The existing download client accepts a full family record.
app.get('/v1/registry/families/:id{[a-z0-9-]+}/sources', (c) =>
	getRegistryView(
		c,
		`families/${c.req.param('id')}.json`,
		'Not Found. Registry family does not exist.',
	),
);

// Frozen manifests and older CLIs still follow these links. Keep them off the public reference.
app.get('/v1/registry/sources/:sha256{[0-9a-f]{64}}', (c) =>
	getSource(c, c.req.param('sha256')),
);
app.get(
	'/v1/registry/sources/:sha256{[0-9a-f]{64}}/preview/:file{[1-9][0-9]*[.]woff2}',
	(c) => getSourcePreview(c, c.req.param('sha256'), c.req.param('file')),
);
app.get('/v1/registry/sources/:sha256{[0-9a-f]{64}}/capabilities', (c) =>
	getRegistryView(
		c,
		`sources/${c.req.param('sha256')}/capabilities.json`,
		'Not Found. Source capabilities do not exist.',
	),
);
app.get('/v1/registry/families/:id{[a-z0-9-]+}/symbols', (c) =>
	getRegistryView(
		c,
		`families/${c.req.param('id')}/symbols.json`,
		'Not Found. Family does not have a symbol catalog.',
	),
);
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
				name: 'Families',
				description:
					'Upstream font families, including those not yet published.',
			},
			{
				name: 'Sources',
				description: 'Original fonts, previews and inspection data.',
			},
			{
				name: 'Reference',
				description: 'Labels, languages, Unicode subsets and axis definitions.',
			},
			{
				name: 'Registry',
				description:
					'Snapshot selection and prepared artifacts for reproducible builds.',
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

openapi.get('/v1/families', ListFamiliesRoute);
openapi.get('/v1/families/:id', GetFamilyRoute);
openapi.get('/v1/families/:id/symbols', GetFamilySymbolsRoute);

openapi.get('/v1/sources/:sha256', GetSourceRoute);
openapi.get('/v1/sources/:sha256/download', DownloadSourceRoute);
openapi.get('/v1/sources/:sha256/preview/:file', GetSourcePreviewRoute);
openapi.get('/v1/sources/:sha256/capabilities', GetSourceCapabilitiesRoute);

openapi.get('/v1/subsets/:id', GetSubsetRoute);
openapi.get('/v1/taxonomy', GetTaxonomyRoute);
openapi.get('/v1/languages', ListLanguagesRoute);
openapi.get('/v1/subsets', ListSubsetsRoute);
openapi.get('/v1/axes', ListAxesRoute);

openapi.get('/v1/registry/revision', GetRegistryRevisionRoute);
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
openapi.get('/v1/registry/subsets/:id', GetRegistrySubsetRoute);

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
