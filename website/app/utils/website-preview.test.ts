import { RouterContextProvider } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';

import { getPreparedArtifact, listPublishedPackages } from '@/generated/api';
import { loader } from '../routes/resources.preview.$id.$kind';
import { websitePreviewHref } from './cdn';
import { loadFontPageBase } from './font-page.server';

vi.mock('@/generated/api', () => ({
	getPreparedArtifact: vi.fn(),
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
