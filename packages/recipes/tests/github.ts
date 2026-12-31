import { execFileSync } from 'node:child_process';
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

export function mockAncestry(
	ancestor: string,
	descendant: string,
	overrides: Record<string, unknown> = {},
) {
	server.use(
		http.get(
			`https://api.github.com/repos/example/recursive/compare/${descendant}...${ancestor}`,
			() =>
				Response.json({
					status: 'behind',
					base_commit: { sha: descendant },
					merge_base_commit: { sha: ancestor },
					...overrides,
				}),
		),
	);
}

export function mockGitHubTree(
	files: Record<string, Uint8Array<ArrayBuffer>>,
	commit = revision,
	{
		sha = commit,
		truncated = false,
		extra = [],
	}: {
		sha?: string;
		truncated?: boolean;
		extra?: Record<string, unknown>[];
	} = {},
) {
	const tree = Object.entries(files).map(([path, bytes]) => {
		server.use(
			http.get(
				`https://raw.githubusercontent.com/example/recursive/${commit}/${path}`,
				() => new Response(bytes),
			),
		);
		return {
			path,
			type: 'blob',
			mode: '100644',
			size: bytes.byteLength,
			sha: execFileSync('git', ['hash-object', '--stdin'], {
				input: bytes,
				encoding: 'utf8',
			}).trim(),
		};
	});
	server.use(
		http.get(
			`https://api.github.com/repos/example/recursive/git/trees/${commit}`,
			({ request }) => {
				if (new URL(request.url).searchParams.get('recursive') !== '1') {
					return new Response(null, { status: 400 });
				}
				return Response.json({ sha, truncated, tree: [...tree, ...extra] });
			},
		),
	);
}

export function mockGitHubRelease(
	archive: Uint8Array<ArrayBuffer>,
	{
		tag = 'v1.0',
		names = ['recursive-1.0.zip'],
		sidecars = {},
		commit = revision,
		published = '2026-01-01T00:00:00Z',
		pinned = false,
		repository = 'example/recursive',
	}: {
		tag?: string;
		names?: string[];
		sidecars?: Record<string, Uint8Array<ArrayBuffer>>;
		commit?: string;
		published?: string;
		pinned?: boolean;
		repository?: string;
	} = {},
) {
	const sha256 = hash('sha256', archive);
	const api = 'https://api.github.com/repos/example/recursive';
	const metadata = () =>
		Response.json({
			url: `https://api.github.com/repos/${repository}/releases/1`,
			tag_name: tag,
			published_at: published,
			assets: [
				...names.map((name) => ({
					name,
					size: archive.length,
					digest: `sha256:${sha256}`,
				})),
				...Object.entries(sidecars).map(([name, bytes]) => ({
					name,
					size: bytes.length,
					digest: `sha256:${hash('sha256', bytes)}`,
				})),
			],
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
	for (const [name, bytes] of Object.entries(sidecars)) {
		server.use(
			http.get(
				`https://github.com/example/recursive/releases/download/${tag}/${name}`,
				() => new Response(bytes),
			),
		);
	}
	return sha256;
}
