import {
	newMathArtifact,
	packageMetadata,
} from '@fontsource-utils/registry/testing/publication';
import { http, server } from '@fontsource-utils/testing/http';
import { RouterContextProvider } from 'react-router';
import { expect, it } from 'vitest';

import { serveApi } from '../../test/api';
import { loader } from '../routes/resources.preview.$id.$kind';
import { websitePreviewHref } from './cdn';
import { getPackageManagerCommands } from './docs/packageManagers';
import {
	getFamilyStyles,
	getFontPageSummary,
	loadFontPage,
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

const capabilitiesPath = `/v1/sources/${packageMetadata.previewSource}/capabilities`;

const serveNewMath = () => {
	const { manifest } = newMathArtifact();
	serveApi('/v1/packages', { 'new-math': { static: '6.0.0' } });
	serveApi('/v1/registry/families/new-math/artifacts/static', manifest);
	serveApi(capabilitiesPath, { unicodeRange: 'U+20-7E' });
	return manifest;
};

it('keeps the prepared family name when loading newer editorial content', async () => {
	const content = {
		'en-US': {
			description: 'New Math supports equations.',
			article: 'Design notes',
		},
	};
	const retirement = {
		status: 'deprecated',
		replacedBy: 'recursive',
		deprecation: {
			retired: true,
			replacements: [{ id: 'recursive', family: 'Recursive' }],
		},
	};
	const styles = { classifications: ['serif'], tags: ['sans/geometric'] };
	serveApi('/v1/families/new-math', {
		...retirement,
		...styles,
		family: 'Renamed',
		content,
	});
	const manifest = serveNewMath();
	const { page, capabilitySource } = await loadFontPage(
		'new-math',
		request.signal,
		'about',
	);
	expect(capabilitySource.sha256).toBe(packageMetadata.previewSource);
	expect(page.registry).toMatchObject({
		family: 'New Math',
		content,
		...styles,
		...retirement,
	});
	expect(page.metadata).toMatchSnapshot();
	expect(page.previewStylesheet).toBe(
		`https://api.fontsource.org/v1/registry/families/new-math/artifacts/static/${manifest.artifact}/index.css`,
	);
});

it('shows only published replacement previews in migration order, keeping CSS family names', async () => {
	const replacements = [
		{ id: 'first', family: 'First' },
		{ id: 'missing', family: 'Missing' },
		{ id: 'second', family: 'Second' },
	];
	const metadata = { defSubset: 'latin', category: 'serif', variable: true };
	serveApi('/v1/fonts', [
		{ ...metadata, id: 'second', family: 'Second' },
		{ ...metadata, id: 'first', family: 'First VF' },
	]);
	serveNewMath();
	serveApi('/v1/families/new-math', {
		status: 'deprecated',
		deprecation: { retired: true, replacements },
	});
	const { replacementPreviews } = await loadFontPage(
		'new-math',
		request.signal,
		'preview',
	);
	expect(replacementPreviews).toEqual([
		{ variable: true, id: 'first', family: 'First VF', displayName: 'First' },
		{ variable: true, id: 'second', family: 'Second', displayName: 'Second' },
	]);
});

it('keeps retirement links usable when replacement previews cannot load', async () => {
	serveApi('/v1/fonts', new Response(null, { status: 503 }));
	serveNewMath();
	const replacements = [{ id: 'recursive', family: 'Recursive' }];
	serveApi('/v1/families/new-math', {
		status: 'deprecated',
		deprecation: { retired: true, replacements },
	});
	const { page, replacementPreviews } = await loadFontPage(
		'new-math',
		request.signal,
		'preview',
	);
	expect(page.registry.deprecation?.replacements).toEqual(replacements);
	expect(replacementPreviews).toBeUndefined();
});

it('keeps the prepared preview available when the catalog is down', async () => {
	serveApi('/v1/families/new-math', new Response(null, { status: 502 }));
	serveNewMath();
	const { page } = await loadFontPage('new-math', request.signal, 'preview');
	expect(page.registry.family).toBe('New Math');
});

it('does not return a stale preview when the request was cancelled', async () => {
	serveNewMath();
	serveApi('/v1/families/new-math', new Response(null, { status: 502 }));
	const controller = new AbortController();
	server.use(
		http.get(`https://api.fontsource.org${capabilitiesPath}`, () => {
			controller.abort();
			return Response.json({});
		}),
	);
	await expect(
		loadFontPage('new-math', controller.signal, 'preview'),
	).rejects.toMatchObject({ name: 'AbortError' });
});

it('links to distinct styles without guessing labels for newer tags', () => {
	expect(
		getFamilyStyles({
			classifications: ['serif'],
			tags: ['future/tag', 'sans/geometric', 'slab/geometric'],
		}),
	).toEqual([
		{ path: '/categories/serif', label: 'Serif' },
		{ path: '/tags/sans/geometric', label: 'Geometric Sans Serif' },
		{ path: '/tags/slab/geometric', label: 'Geometric Slab Serif' },
	]);
});

function serveRecursive() {
	const id = 'recursive';
	serveApi(`/v1/families/${id}`, {
		id,
		family: 'Renamed',
		previewSource: packageMetadata.previewSource,
		sources: packageMetadata.sources,
		displayName: 'recursive',
	});
	serveApi(`/v1/packages/${id}/variable/6.0.0`, {
		metadata: {
			id,
			family: 'Recursive',
			category: 'sans-serif',
			defaultSubset: 'latin',
		},
		manifest: {
			schemaVersion: 1,
			family: 'Recursive',
			sourceModified: '2026-08-01',
			entrypoints: { 'index.css': [0], 'mono.css': [0] },
			faces: [
				{
					weight: '300 1000',
					subset: 'latin',
					sliceIndex: 0,
					isVariable: true,
					axisKey: 'MONO',
					unicodeRange: 'U+20-7E',
					sources: [
						{ filename: 'recursive-latin-mono-normal.woff2', format: 'woff2' },
					],
					style: 'normal',
					axes: [{ tag: 'MONO', min: 0, max: 1, default: 0.5 }],
				},
			],
		},
	});
}

it('offers separately pinned static and variable stylesheets for installation', async () => {
	serveRecursive();
	const id = 'recursive';
	// Older Workers can still return the complete inventory during rollout.
	server.use(
		http.get('https://api.fontsource.org/v1/packages', ({ request }) => {
			expect(new URL(request.url).search).toBe('?id=recursive');
			return Response.json({
				abel: { static: '6.0.2' },
				[id]: { static: '6.0.1', variable: '6.0.0' },
			});
		}),
	);
	serveApi(`/v1/packages/${id}/static/6.0.1`, {
		metadata: {
			id,
			family: 'Recursive Static',
			category: 'sans-serif',
			defaultSubset: 'latin',
		},
		manifest: {
			schemaVersion: 1,
			family: 'Recursive Static',
			sourceModified: '2026-08-01',
			faces: [
				{
					weight: 400,
					style: 'normal',
					subset: 'latin',
					sliceIndex: 0,
					isVariable: false,
					unicodeRange: 'U+20-7E',
					sources: [
						{ filename: 'recursive-latin-400-normal.woff2', format: 'woff2' },
					],
				},
			],
			entrypoints: { 'index.css': [0], '400.css': [0], 'latin.css': [0] },
		},
	});
	const page = await loadFontUsePage(id, request.signal);
	expect(page.displayName).toBe('recursive');
	expect(page.metadata.family).toBe('Recursive');
	expect(page.packages.static?.metadata.family).toBe('Recursive Static');
	expect(page.packages.static?.version).toBe('6.0.1');
	expect(page.packages.variable?.version).toBe('6.0.0');
	expect(Object.keys(page.packages.static?.manifest.entrypoints ?? {})).toEqual(
		['index.css', '400.css'],
	);
});

it('previews only the preferred release when a dual family has no prepared build', async () => {
	serveRecursive();
	serveApi('/v1/packages', {
		recursive: { static: '6.0.1', variable: '6.0.0' },
	});
	serveApi(
		'/v1/registry/families/recursive/artifacts/variable',
		new Response(null, { status: 404 }),
	);
	serveApi(capabilitiesPath, { unicodeRange: 'U+20-7E' });
	const { page } = await loadFontPage('recursive', request.signal, 'preview');
	expect(page.previewStylesheet).toBe(
		'https://cdn.jsdelivr.net/npm/@fontsource-variable/recursive@6.0.0/index.css',
	);
	expect(page.variable?.axes.MONO).toEqual({
		min: '0',
		max: '1',
		default: '0.5',
		step: '0.01',
	});
	expect(getFontPageSummary(page)).toBe('recursive is a sans-serif font.');
	expect(page).not.toHaveProperty('packages');
});

it('requires the family record when the prepared preview is unavailable', async () => {
	serveApi('/v1/packages', { recursive: { variable: '6.0.0' } });
	serveApi(
		'/v1/registry/families/recursive/artifacts/variable',
		new Response(null, { status: 404 }),
	);
	// The package can fail before the registry response arrives.
	let failPackage: () => void;
	const packageFailed = new Promise<void>((resolve) => {
		failPackage = resolve;
	});
	server.use(
		http.get('https://api.fontsource.org/v1/families/recursive', async () => {
			await packageFailed;
			return new Response(null, { status: 502 });
		}),
		http.get(
			'https://api.fontsource.org/v1/packages/recursive/variable/6.0.0',
			() => {
				void failPackage();
				return new Response(null, { status: 404 });
			},
		),
	);
	await expect(
		loadFontPage('recursive', request.signal, 'preview'),
	).rejects.toMatchObject({
		status: 503,
	});
});

it('pins historical installs across all package managers', () => {
	expect(
		getPackageManagerCommands('@fontsource/andada@4.5.0', true),
	).toMatchSnapshot();
});

it('falls back to the shipped manifest when a prepared preview is missing', async () => {
	const { id, family } = packageMetadata;
	serveApi('/v1/packages', { [id]: { static: '6.0.0' } });
	serveApi(
		`/v1/registry/families/${id}/artifacts/static`,
		new Response(null, { status: 404 }),
	);
	serveApi(`/v1/families/${id}`, {
		...packageMetadata,
		family: 'Renamed',
	});
	serveApi(`/v1/packages/${id}/static/6.0.0`, {
		metadata: { id, family, category: 'serif', defaultSubset: 'full' },
		manifest: newMathArtifact().manifest.manifest,
	});
	serveApi(capabilitiesPath, { unicodeRange: 'U+20-7E' });
	const { page } = await loadFontPage(id, request.signal, 'glyphs');
	expect(page.metadata.family).toBe(family);
	expect(page.displayName).toBe(family);
	expect(page.previewStylesheet).toBe(
		'https://cdn.jsdelivr.net/npm/@fontsource/new-math@6.0.0/index.css',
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
			example: { static: '6.0.0', variable: '6.0.1' },
		});
		const response = await resolve();
		expect(response.headers.get('Location')).toBe(
			'https://cdn.jsdelivr.net/npm/@fontsource-variable/example@6.0.1/index.css',
		);
		expect(response.headers.get('Cache-Control')).toBe(caching);
	},
);
