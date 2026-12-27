import { hash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { http, server } from '@fontsource-utils/testing/http';

export const revision = 'a'.repeat(40);
export const licenseUrl = `https://raw.githubusercontent.com/example/recursive/${revision}/OFL.txt`;
export const license = await readFile(
	new URL(
		'../../../registry/data/families/google/abel/license.txt',
		import.meta.url,
	),
);

export function mockGitHubRelease(
	archive: Uint8Array<ArrayBuffer>,
	{
		tag = 'v1.0',
		names = ['recursive-1.0.zip'],
		commit = revision,
		published = '2026-01-01T00:00:00Z',
		pinned = false,
		repository = 'example/recursive',
	} = {},
) {
	const sha256 = hash('sha256', archive);
	const api = 'https://api.github.com/repos/example/recursive';
	const metadata = () =>
		Response.json({
			url: `https://api.github.com/repos/${repository}/releases/1`,
			tag_name: tag,
			published_at: published,
			assets: names.map((name) => ({
				name,
				size: archive.length,
				digest: `sha256:${sha256}`,
			})),
		});
	if (!pinned) {
		server.use(http.get(`${api}/releases/latest`, metadata));
	}
	server.use(
		http.get(`${api}/releases/tags/${tag}`, metadata),
		http.get(`${api}/commits/refs%2Ftags%2F${tag}`, () => new Response(commit)),
		http.get(licenseUrl.replace(revision, commit), () => new Response(license)),
		http.get(
			`https://github.com/example/recursive/releases/download/${tag}/${names[0]}`,
			() => new Response(archive),
		),
	);
	return sha256;
}
