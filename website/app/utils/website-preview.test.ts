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
	getFontPageSummary,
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
	serveApi('/v1/packages', { 'new-math': { static: '6.0.0' } });
	serveApi('/v1/registry/families/new-math/artifacts/static', manifest);
	return { manifest, base: loadFontPageBase('new-math', request.signal) };
};

it('keeps the prepared family name when loading newer editorial content', async () => {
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

it.each([
	{ id: 'rubik', project: 'rubik', recipient: 'Cyreal' },
	{ id: 'rubik-one', project: 'rubik', recipient: undefined },
	{ id: 'rubik', project: 'rubik-fork', recipient: undefined },
])(
	'checks both the family and project for donations to $id from $project',
	async ({ id, project, recipient }) => {
		const { manifest } = newMathArtifact();
		serveApi('/v1/packages', { [id]: { static: '6.0.0' } });
		serveApi(`/v1/registry/families/${id}/artifacts/static`, {
			...manifest,
			id,
			metadata: {
				...manifest.metadata,
				id,
				designer: 'Cyreal',
				project: { repository: `https://github.com/googlefonts/${project}` },
			},
		});
		const page = await loadFontPageBase(id, request.signal);
		expect(page.metadata.donation?.name).toBe(recipient);
	},
);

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

function serveRecursive() {
	const id = 'recursive';
	serveApi(`/v1/registry/families/${id}`, {
		id,
		family: 'Renamed',
		displayName: 'recursive',
		project: { repository: 'https://github.com/googlefonts/recursive' },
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
}

it('uses the promoted variable defaults and fractional axis steps', async () => {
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
		manifest: { faces: [{ weight: 400, style: 'normal' }] },
	});
	const page = await loadFontUsePage(id, request.signal);
	expect(page.displayName).toBe('recursive');
	expect(page.metadata.family).toBe('Recursive');
	expect(page.metadata.donation).toEqual({
		name: 'Arrow Type',
		url: 'https://github.com/sponsors/arrowtype?frequency=one-time',
	});
	expect(page.packages.static?.metadata.family).toBe('Recursive Static');
	expect(page.previewStylesheet).toBe(
		'https://cdn.jsdelivr.net/npm/@fontsource-variable/recursive@6.0.0/index.css',
	);
	expect(page.variable?.axes.MONO).toEqual({
		min: '0',
		max: '1',
		default: '0.5',
		step: '0.01',
	});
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
	const page = await loadFontPageBase('recursive', request.signal);
	expect(page.previewStylesheet).toBe(
		'https://cdn.jsdelivr.net/npm/@fontsource-variable/recursive@6.0.0/index.css',
	);
	expect(getFontPageSummary(page)).toBe('recursive is a sans-serif font.');
	expect(page).not.toHaveProperty('packages');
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
	serveApi(`/v1/registry/families/${id}`, {
		...packageMetadata,
		family: 'Renamed',
	});
	serveApi(`/v1/packages/${id}/static/6.0.0`, {
		metadata: { id, family, category: 'serif', defaultSubset: 'full' },
		manifest: newMathArtifact().manifest.manifest,
	});
	const page = await loadFontPageBase(id, request.signal);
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
