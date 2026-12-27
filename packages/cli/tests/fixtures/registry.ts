import { hash } from 'node:crypto';

import { newMathArtifact } from '@fontsource-utils/registry/testing/publication';
import { temporaryDirectory } from '@fontsource-utils/testing/files';
import { http, server } from '@fontsource-utils/testing/http';
import { vi } from 'vitest';

export async function createCliWorkspace(parent?: string) {
	const root = await temporaryDirectory('fontsource-cli', parent);
	vi.stubEnv('XDG_CACHE_HOME', root);
	return root;
}

const artifact = 'a'.repeat(64);
const revision = 'b'.repeat(40);
const base = '/v1/registry/families/new-math/artifacts';
const font = 'files/new-math-full-400-normal.woff2';
const css = `/* pinned */ @font-face{src:url('./${font}') format('woff2')}`;

function prepared(
	assets: Map<string, Buffer>,
	kind: 'static' | 'variable',
	identity: string,
	both: boolean,
) {
	const { manifest: output } = newMathArtifact();
	output.kind = kind;
	output.artifact = identity;
	output.profile = 'test';
	if (both) {
		output.metadata.distribution.variable = [
			{
				source: output.metadata.previewSource,
				style: 'normal',
				axisKey: 'wght',
			},
		];
	}
	for (const face of output.manifest.faces) {
		face.isVariable = kind === 'variable';
	}
	output.files = [...assets].map(([path, content]) => ({
		path,
		sha256: hash('sha256', content),
		size: content.length,
		url: `${base}/${kind}/${identity}/${path}`,
	}));
	return output;
}

export function mockDownloadRegistry(
	failure?: 'corrupt' | 'incomplete' | 'mixed' | 'missing',
) {
	const bytes = Buffer.from('verified web-font bytes');
	const assets = new Map([
		['index.css', Buffer.from(css)],
		['400.css', Buffer.from(css)],
		[font, bytes],
	]);
	const requests: string[] = [];
	server.use(
		http.get('https://api.fontsource.org/v1/registry/*', ({ request }) => {
			const url = new URL(request.url);
			const path = url.pathname + url.search;
			requests.push(path);
			if (path === '/v1/registry/revision') {
				return Response.json({ revision });
			}
			if (path === `/v1/registry/families?revision=${revision}`) {
				return Response.json([{ id: 'new-math' }], {
					headers: { 'X-Registry-Revision': revision },
				});
			}
			if (failure === 'missing' && path.startsWith(`${base}/`)) {
				return new Response(null, { status: 404 });
			}
			if (path === `${base}/static`) {
				return Response.json(
					prepared(
						assets,
						'static',
						artifact,
						failure === 'incomplete' || failure === 'mixed',
					),
				);
			}
			if (path === `${base}/variable?artifact=${artifact}`) {
				return failure === 'mixed'
					? Response.json(prepared(assets, 'variable', 'b'.repeat(64), true))
					: new Response(null, { status: 404 });
			}
			const prefix = `${base}/static/${artifact}/`;
			const file = assets.get(path.slice(prefix.length));
			if (!file || !path.startsWith(prefix)) {
				throw new Error(`Unexpected URL: ${url}`);
			}
			return new Response(
				failure === 'corrupt' ? Buffer.alloc(file.length) : file,
			);
		}),
	);
	return { requests, bytes, css, font, base, artifact, revision };
}
