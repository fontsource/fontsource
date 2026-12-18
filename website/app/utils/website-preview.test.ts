import {
	getFont,
	getPackageOutput,
	getPreparedArtifact,
	getRegistryFamily,
	getVariableFont,
	listPublishedPackages,
} from '@fontsource-utils/api';
import { RouterContextProvider } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';

import { loader as useLoader } from '../routes/fonts.$id.use';
import { loader } from '../routes/resources.preview.$id.$kind';
import { websitePreviewHref } from './cdn';
import { getPackageManagerCommands } from './docs/packageManagers';
import { loadFontPageBase, loadFontUsePage } from './font-page.server';

vi.mock('cloudflare:workers', () => ({ env: {} }));
vi.mock(import('@fontsource-utils/api'), async (original) => ({
	...(await original()),
	getFont: vi.fn(),
	getPackageOutput: vi.fn(),
	getPreparedArtifact: vi.fn(),
	getRegistryFamily: vi.fn(),
	getVariableFont: vi.fn(),
	listPublishedPackages: vi.fn(),
}));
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
beforeEach(() => vi.resetAllMocks());

it('loads a prepared family page while its install version is still v5', async () => {
	const url = `/v1/registry/families/new-math/artifacts/static/${'a'.repeat(64)}/index.css`;
	vi.mocked(listPublishedPackages).mockResolvedValue({
		'new-math': { static: '5.2.0' },
	});
	vi.mocked(getPreparedArtifact, {
		partial: true,
		deep: true,
	}).mockResolvedValue({
		metadata: {
			id: 'new-math',
			family: 'New Math',
			classifications: ['serif'],
			license: { id: 'OFL-1.1' },
			distribution: { characters: { type: 'all' } },
			sourceModified: '2026-01-01',
		},
		manifest: { faces: [{ weight: 400, style: 'normal', subset: 'full' }] },
		files: [{ path: 'index.css', url, size: 1, sha256: 'b'.repeat(64) }],
	});
	const page = await loadFontPageBase('new-math', request.signal);
	expect(page.metadata).toMatchObject({
		family: 'New Math',
		version: '5.2.0',
		weights: [400],
		styles: ['normal'],
	});
	expect(page.previewStylesheet).toBe(`https://api.fontsource.org${url}`);
});

it('uses the shipped name and manifest only for the v6 scope of a mixed family', async () => {
	const id = 'new-math';
	const family = 'New Math';
	const manifest = {
		sourceModified: '2026-01-01',
		faces: [{ weight: 500, style: 'normal', subset: 'full' }],
	};
	vi.mocked(getRegistryFamily, { partial: true }).mockResolvedValue({
		id,
		family: 'Renamed upstream',
	});
	vi.mocked(getFont, { partial: true }).mockResolvedValue({
		id,
		family: 'Legacy Math',
	});
	vi.mocked(getPackageOutput, { partial: true, deep: true }).mockResolvedValue({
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
	vi.mocked(getRegistryFamily, { partial: true }).mockResolvedValue({
		id,
		family: 'Renamed',
	});
	vi.mocked(getPackageOutput, { partial: true, deep: true }).mockResolvedValue({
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
	vi.mocked(listPublishedPackages).mockResolvedValue({
		[id]: { static: version },
	});
	vi.mocked(getPreparedArtifact).mockRejectedValue(
		new Response(null, { status: 404 }),
	);
	vi.mocked(getRegistryFamily).mockRejectedValue(
		new Response(null, { status: 404 }),
	);
	vi.mocked(getFont, { partial: true, deep: true }).mockResolvedValue({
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
	vi.mocked(getRegistryFamily).mockRejectedValue(
		new Response(null, { status: 502 }),
	);
	await expect(loadFontUsePage(id, request.signal)).rejects.toMatchObject({
		status: 503,
	});
});

it('keeps both promoted scopes usable by tabs opened before the loader changed', async () => {
	vi.mocked(getRegistryFamily, { partial: true }).mockResolvedValue({
		id: 'lineal',
	});
	vi.mocked(getFont, { partial: true }).mockResolvedValue({
		id: 'lineal',
		family: 'Lineal',
		subsets: ['latin'],
		unicodeRange: { latin: 'U+0000-00FF' },
		variants: {},
	});
	const axes = { wght: { min: '100', max: '900', default: '400', step: '1' } };
	vi.mocked(getVariableFont).mockResolvedValue({ family: 'Lineal', axes });
	const page = await loadFontUsePage('lineal', request.signal, {
		static: '5.1.0',
		variable: '5.2.2',
	});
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
	expect(getVariableFont).toHaveBeenCalledTimes(1);
	expect(getPackageOutput).not.toHaveBeenCalled();
});

it.each(['registry', 'axes', 'slices'])(
	'reloads old install tabs when %s data is unavailable without looping',
	async (missing) => {
		const id = 'example';
		const url = new URL(
			'https://fontsource.test/fonts/example/use?tab=install',
		);
		vi.mocked(listPublishedPackages).mockResolvedValue({
			example: { variable: '5.2.2' },
		});
		vi.mocked(getFont, { partial: true }).mockResolvedValue({
			id,
			family: 'Example',
		});
		if (missing === 'registry') {
			vi.mocked(getRegistryFamily).mockRejectedValue(
				new Response(null, { status: 404 }),
			);
		} else {
			vi.mocked(getRegistryFamily, {
				partial: true,
				deep: true,
			}).mockResolvedValue({
				id,
				distribution: {
					characters: {
						type: 'subsets',
						slicing: missing === 'slices' ? 'japanese' : undefined,
					},
				},
			});
		}
		if (missing === 'axes') {
			vi.mocked(getVariableFont).mockRejectedValue(
				new Response(null, { status: 404 }),
			);
		} else {
			vi.mocked(getVariableFont).mockResolvedValue({
				family: 'Example',
				axes: {},
			});
		}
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
	vi.mocked(getPreparedArtifact).mockRejectedValue(missing);
	vi.mocked(getVariableFont).mockRejectedValue(missing);
	vi.mocked(listPublishedPackages).mockResolvedValue({
		lineal: { static: '5.1.0', variable: '5.2.2' },
	});
	vi.mocked(getRegistryFamily, { partial: true }).mockResolvedValue({
		id: 'lineal',
	});
	vi.mocked(getFont, { partial: true }).mockResolvedValue({
		id: 'lineal',
		family: 'Lineal',
	});
	const page = await loadFontPageBase('lineal', request.signal);
	expect(page.variable).toEqual({ family: 'Lineal', axes: {} });
	expect(page.previewStylesheet).toBe(
		'https://cdn.jsdelivr.net/npm/@fontsource-variable/lineal@5.2.2/index.css',
	);
});

it('uses the immutable web build without consulting npm', async () => {
	const url = `/v1/registry/families/example/artifacts/variable/${'a'.repeat(64)}/index.css`;
	vi.mocked(getPreparedArtifact, { partial: true }).mockResolvedValue({
		files: [{ path: 'index.css', url, size: 1, sha256: 'b'.repeat(64) }],
	});
	const response = await resolve();
	expect(response.status).toBe(302);
	expect(response.headers.get('Location')).toBe(
		`https://api.fontsource.org${url}`,
	);
	expect(listPublishedPackages).not.toHaveBeenCalled();
});
it.each([
	[404, 'public, max-age=60'],
	[502, 'no-store'],
] as const)(
	'retains the exact promoted scope on a %i',
	async (status, caching) => {
		vi.mocked(getPreparedArtifact).mockRejectedValue(
			new Response(null, { status }),
		);
		vi.mocked(listPublishedPackages).mockResolvedValue({
			example: { static: '5.1.0', variable: '5.3.1' },
		});
		const response = await resolve();
		expect(response.headers.get('Location')).toBe(
			'https://cdn.jsdelivr.net/npm/@fontsource-variable/example@5.3.1/index.css',
		);
		expect(response.headers.get('Cache-Control')).toBe(caching);
	},
);
