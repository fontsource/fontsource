import {
	newMathArtifact,
	packageMetadata,
} from '@fontsource-utils/registry/testing/publication';
import { RouterContextProvider } from 'react-router';
import { expect, it } from 'vitest';

import { serveApi } from '../../test/api';
import { loader as useLoader } from '../routes/fonts.$id.use';
import { loader } from '../routes/resources.preview.$id.$kind';
import { websitePreviewHref } from './cdn';
import { getPackageManagerCommands } from './docs/packageManagers';
import {
	loadFontPageBase,
	loadFontPageWithContent,
	loadFontUsePage,
} from './font-page.server';

const request = new Request(
	new URL(websitePreviewHref('example', true), 'https://fontsource.test'),
);
const resolve = () =>
	loader({
		request,
		params: { id: 'example', kind: 'variable' },
		context: new RouterContextProvider(),
		url: new URL(request.url),
		pattern: '/resources/preview/:id/:kind',
	});

const loadNewMathPage = () => {
	const { manifest } = newMathArtifact();
	serveApi('/v1/packages', { 'new-math': { static: '5.2.0' } });
	serveApi('/v1/registry/families/new-math/artifacts/static', manifest);
	return { manifest, base: loadFontPageBase('new-math', request.signal) };
};

it('loads a prepared family page while its install version is still v5', async () => {
	const content = {
		'en-US': {
			description: 'New Math supports equations.',
			article: 'Design notes',
		},
	};
	serveApi('/v1/registry/families/new-math', {
		family: 'Renamed',
		content,
	});
	const { manifest, base } = loadNewMathPage();
	const page = await loadFontPageWithContent(base, request.signal);
	expect(page.registry).toMatchObject({ family: 'New Math', content });
	expect(page.metadata).toMatchSnapshot();
	expect(page.previewStylesheet).toBe(
		`https://api.fontsource.org/v1/registry/families/new-math/artifacts/static/${manifest.artifact}/index.css`,
	);
});

it('keeps the prepared preview available when the catalog is down', async () => {
	serveApi(
		'/v1/registry/families/new-math',
		new Response(null, { status: 502 }),
	);
	const { base } = loadNewMathPage();
	await expect(loadFontPageWithContent(base, request.signal)).resolves.toEqual(
		await base,
	);
});

it('uses the shipped name and manifest only for the v6 scope of a mixed family', async () => {
	const { id, family } = packageMetadata;
	const manifest = {
		sourceModified: '2026-01-01',
		faces: [{ weight: 500, style: 'normal', subset: 'full' }],
	};
	serveApi(`/v1/registry/families/${id}`, {
		...packageMetadata,
		family: 'Renamed upstream',
	});
	serveApi(`/v1/fonts/${id}`, {
		id,
		family: 'Legacy Math',
	});
	serveApi(`/v1/variable/${id}`, new Response(null, { status: 404 }));
	serveApi(`/v1/packages/${id}/static/6.0.0`, {
		metadata: { id, family, category: 'serif', defaultSubset: 'full' },
		manifest,
	});
	const page = await loadFontUsePage(id, request.signal, {
		static: '6.0.0',
		variable: '5.2.1',
	});
	expect(page.packages.static?.manifest).toEqual(manifest);
	expect(page.packages.variable?.manifest).toBeUndefined();
	expect({
		metadata: page.packages.static?.metadata,
		variableFamily: page.packages.variable?.metadata.family,
		stylesheet: page.previewStylesheet,
	}).toMatchSnapshot();
});

it('uses the promoted variable defaults and fractional axis steps', async () => {
	const id = 'recursive';
	serveApi(`/v1/registry/families/${id}`, {
		id,
		family: 'Renamed',
	});
	serveApi(`/v1/packages/${id}/variable/6.0.0`, {
		metadata: {
			id,
			family: 'Recursive',
			category: 'sans-serif',
			defaultSubset: 'latin',
		},
		manifest: {
			faces: [
				{
					weight: '300 1000',
					style: 'normal',
					axes: [{ tag: 'MONO', min: 0, max: 1, default: 0.5 }],
				},
			],
		},
	});
	const page = await loadFontUsePage(id, request.signal, { variable: '6.0.0' });
	expect(page.variable?.axes.MONO).toEqual({
		min: '0',
		max: '1',
		default: '0.5',
		step: '0.01',
	});
});

it('pins historical installs across all package managers', () => {
	expect(
		getPackageManagerCommands('@fontsource/andada@4.5.0', true),
	).toMatchSnapshot();
});

it('keeps legacy search results installable without claiming a registry source', async () => {
	const id = 'material-symbols';
	const version = '5.3.13';
	serveApi('/v1/packages', {
		[id]: { static: version },
	});
	serveApi(
		`/v1/registry/families/${id}/artifacts/static`,
		new Response(null, { status: 404 }),
	);
	serveApi(`/v1/registry/families/${id}`, new Response(null, { status: 404 }));
	serveApi(`/v1/fonts/${id}`, {
		id,
		family: 'Material Symbols',
		variants: {
			400: {
				normal: {
					latin: {
						url: {
							woff2: `https://cdn.fontsource.org/fonts/${id}@${version}/latin-400-normal.woff2`,
						},
					},
				},
			},
		},
	});
	const redirect = await loadFontPageBase(id, request.signal).catch(
		(error: unknown) => error,
	);
	expect.assert(redirect instanceof Response);
	expect(redirect.status).toBe(302);
	expect(redirect.headers.get('Location')).toBe(
		'/fonts/material-symbols/use?tab=web',
	);
	const page = await loadFontUsePage(id, request.signal);
	expect(page.registry).toBeUndefined();
	expect(page.packages.static?.version).toBe(version);
	expect(page.previewStylesheet).toBe(
		'https://cdn.jsdelivr.net/npm/@fontsource/material-symbols@5.3.13/index.css',
	);
	expect(page.packages.static?.manifest).toBeUndefined();
	serveApi(`/v1/registry/families/${id}`, new Response(null, { status: 502 }));
	await expect(loadFontUsePage(id, request.signal)).rejects.toMatchObject({
		status: 503,
	});
});

const linealVersions = { static: '5.1.0', variable: '5.2.2' };
const lineal = { id: 'lineal', family: 'Lineal' };

it('keeps both promoted scopes usable by tabs opened before the loader changed', async () => {
	serveApi('/v1/registry/families/lineal', { id: 'lineal' });
	serveApi('/v1/fonts/lineal', {
		...lineal,
		subsets: ['latin'],
		unicodeRange: { latin: 'U+0000-00FF' },
		variants: {},
	});
	const axes = { wght: { min: '100', max: '900', default: '400', step: '1' } };
	serveApi('/v1/variable/lineal', { family: 'Lineal', axes });
	const page = await loadFontUsePage('lineal', request.signal, linealVersions);
	expect(page.packages.static?.version).toBe('5.1.0');
	expect(page.previewStylesheet).toBe(
		'https://cdn.jsdelivr.net/npm/@fontsource-variable/lineal@5.2.2/index.css',
	);
	for (const pkg of Object.values(page.packages)) {
		expect(pkg?.legacy).toEqual({
			subsets: ['latin'],
			unicodeRange: { latin: 'U+0000-00FF' },
		});
	}
	expect(page.packages.variable?.variable?.axes).toEqual(axes);
	expect(page.variable?.axes).toEqual(axes);
});

it.each(['registry', 'axes', 'slices'])(
	'reloads old install tabs when %s data is unavailable without looping',
	async (missing) => {
		const id = 'example';
		const url = new URL(
			'https://fontsource.test/fonts/example/use?tab=install',
		);
		serveApi('/v1/packages', {
			example: { variable: '5.2.2' },
		});
		serveApi('/v1/fonts/example', {
			id,
			family: 'Example',
		});
		serveApi(
			'/v1/registry/families/example',
			missing === 'registry'
				? new Response(null, { status: 404 })
				: {
						id,
						distribution: {
							characters: {
								type: 'subsets',
								slicing: missing === 'slices' ? 'japanese' : undefined,
							},
						},
					},
		);
		serveApi(
			'/v1/variable/example',
			missing === 'axes'
				? new Response(null, { status: 404 })
				: { family: 'Example', axes: {} },
		);
		const load = (request: Request) =>
			useLoader({
				request,
				params: { id },
				context: new RouterContextProvider(),
				url,
				pattern: '/fonts/:id/use',
			});
		const response = await load(
			new Request(`${url.origin}${url.pathname}.data${url.search}`),
		).catch((error: Response) => error);
		if (!(response instanceof Response)) {
			throw new Error('Expected a document redirect');
		}
		expect(response.headers.get('Location')).toBe(
			'/fonts/example/use?tab=install',
		);
		expect(response.headers.get('X-Remix-Reload-Document')).toBe('true');
		await expect(load(new Request(url))).resolves.toMatchObject({
			data: { metadata: { id } },
		});
	},
);

it('previews the variable stylesheet even when the legacy catalog has no axes', async () => {
	const missing = new Response(null, { status: 404 });
	serveApi('/v1/registry/families/lineal/artifacts/variable', missing);
	serveApi('/v1/variable/lineal', missing);
	serveApi('/v1/packages', {
		lineal: linealVersions,
	});
	serveApi('/v1/registry/families/lineal', { id: 'lineal' });
	serveApi('/v1/fonts/lineal', lineal);
	const page = await loadFontPageBase('lineal', request.signal);
	expect(page.variable).toEqual({ family: 'Lineal', axes: {} });
	expect(page.previewStylesheet).toBe(
		'https://cdn.jsdelivr.net/npm/@fontsource-variable/lineal@5.2.2/index.css',
	);
});

it('uses the immutable web build without consulting npm', async () => {
	const url = `/v1/registry/families/example/artifacts/variable/${'a'.repeat(64)}/index.css`;
	serveApi('/v1/registry/families/example/artifacts/variable', {
		files: [{ path: 'index.css', url, size: 1, sha256: 'b'.repeat(64) }],
	});
	const response = await resolve();
	expect(response.status).toBe(302);
	expect(response.headers.get('Location')).toBe(
		`https://api.fontsource.org${url}`,
	);
});
it.each([
	[404, 'public, max-age=60'],
	[502, 'no-store'],
] as const)(
	'retains the exact promoted scope on a %i',
	async (status, caching) => {
		serveApi(
			'/v1/registry/families/example/artifacts/variable',
			new Response(null, { status }),
		);
		serveApi('/v1/packages', {
			example: { static: '5.1.0', variable: '5.3.1' },
		});
		const response = await resolve();
		expect(response.headers.get('Location')).toBe(
			'https://cdn.jsdelivr.net/npm/@fontsource-variable/example@5.3.1/index.css',
		);
		expect(response.headers.get('Cache-Control')).toBe(caching);
	},
);
