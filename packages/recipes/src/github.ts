import { posix } from 'node:path';

import { sha256 as digest } from '@fontsource-utils/formats/content';
import { z } from 'zod';

import { normalizeNotice, noticeLimit } from './archive.ts';
import { releaseSchema as pinSchema, type Selection } from './recipe.ts';

const releaseSchema = z.object({
	url: z.string(),
	tag_name: pinSchema.shape.tag,
	published_at: pinSchema.shape.published,
	assets: z.array(
		z.object({
			name: z.string(),
			size: z.int().nonnegative(),
			digest: z.string().nullish(),
		}),
	),
});

const connectTimeout = z.object({
	cause: z.object({ code: z.literal('UND_ERR_CONNECT_TIMEOUT') }),
});

// An individual recipe can fail independently. A scan-wide failure must
// leave the existing review untouched.
export class ScanError extends Error {}

export async function request(
	url: string,
	accept: string,
	token?: string,
	query?: string,
) {
	const headers: Record<string, string> = { Accept: accept };
	// Asset downloads redirect to storage. Authenticate only GitHub API calls.
	if (token && new URL(url).origin === 'https://api.github.com') {
		headers.Authorization = `Bearer ${token}`;
	}
	if (query) {
		headers['Content-Type'] = 'application/json';
	}
	const asset = url.startsWith('https://github.com/');
	// ZIPs can be 128 MiB. Retry only connection timeouts, within the same
	// deadline; never retry a rejected redirect, HTTP response or invalid bytes.
	const signal = AbortSignal.timeout(asset ? 180_000 : 60_000);
	const send = () =>
		fetch(url, {
			headers,
			method: query ? 'POST' : 'GET',
			body: query ? JSON.stringify({ query }) : undefined,
			redirect: asset ? 'follow' : 'error',
			signal,
		});
	const response = await send().catch((error: unknown) => {
		if (!connectTimeout.safeParse(error).success) {
			throw error;
		}
		return send();
	});
	if (response.status === 401 && headers.Authorization) {
		throw new ScanError(
			'GitHub token rejected or expired; restart the scan with a fresh token',
		);
	}
	// Stop the whole scan rather than sending more requests against an exhausted quota.
	if (
		response.status === 429 ||
		(response.status === 403 &&
			new URL(url).origin === 'https://api.github.com' &&
			(response.headers.has('retry-after') ||
				response.headers.get('x-ratelimit-remaining') === '0' ||
				(await response.clone().text()).includes('secondary rate limit')))
	) {
		const retry = response.headers.get('retry-after');
		const reset = response.headers.get('x-ratelimit-reset');
		throw new ScanError(
			`GitHub rate limit reached: ${url}. ` +
				(retry
					? `Retry after ${retry}s.`
					: reset
						? `Quota resets at Unix time ${reset}.`
						: 'Retry later.'),
		);
	}
	if (response.status === 403 && headers.Authorization) {
		throw new ScanError(
			'GitHub API access denied; check the installation permissions',
		);
	}
	if (!response.ok) {
		throw new Error(`${url}: HTTP ${response.status}`);
	}
	return response;
}

export async function download(url: string, limit: number) {
	return readBytes(await request(url, 'application/octet-stream'), limit);
}

export async function readBytes(response: Response, limit: number) {
	const chunks: Uint8Array[] = [];
	let size = 0;
	for await (const chunk of response.body ?? []) {
		size += chunk.byteLength;
		if (size > limit) {
			throw new Error(`${response.url}: download exceeds size limit`);
		}
		chunks.push(chunk);
	}
	return Buffer.concat(chunks);
}

export async function releaseInfo(
	repository: string,
	pinned?: string,
	token?: string,
) {
	const api = `https://api.github.com/repos/${repository}`;
	const ref = pinned ? `tags/${encodeURIComponent(pinned)}` : 'latest';
	const response = await request(
		`${api}/releases/${ref}`,
		'application/vnd.github+json',
		token,
	);
	const release = releaseSchema.parse(await response.json());
	if (!release.url.toLowerCase().startsWith(`${api}/releases/`.toLowerCase())) {
		throw new Error(`Release repository differs from ${repository}`);
	}
	if (pinned && release.tag_name !== pinned) {
		throw new Error(`Expected tag ${pinned}, got ${release.tag_name}`);
	}
	return release;
}

export function matchingAssets<T extends { name: string }>(
	assets: T[],
	pattern: string,
) {
	return assets.filter(
		({ name }) =>
			pinSchema.shape.asset.safeParse(name).success &&
			posix.matchesGlob(name, pattern),
	);
}

export type ReleaseInfo = Awaited<ReturnType<typeof releaseInfo>>;
export function selectAsset(
	{ repository, asset }: Selection,
	{ tag_name: tag, assets }: ReleaseInfo,
	pinnedAsset?: string,
) {
	const matches = pinnedAsset
		? assets.filter((item) => item.name === pinnedAsset)
		: matchingAssets(assets, asset);
	if (matches.length !== 1) {
		throw new Error(
			`${repository}@${tag}: expected one ZIP matching ${pinnedAsset ?? asset}, found ${matches.length}`,
		);
	}
	const zip = matches[0];
	if (!zip.size || zip.size > 128 * 1024 * 1024) {
		throw new Error('Release ZIP must be nonempty and at most 128 MiB');
	}

	return zip;
}

export async function resolveRevision(
	repository: string,
	tag: string,
	token?: string,
) {
	// target_commitish can be a moving branch. Resolve the actual release tag.
	const commit = await request(
		`https://api.github.com/repos/${repository}/commits/${encodeURIComponent(`refs/tags/${tag}`)}`,
		'application/vnd.github.sha',
		token,
	);
	return pinSchema.shape.revision.parse((await commit.text()).trim());
}

// Compare in reverse so both requested SHAs are present in the response:
// the descendant is the base and the ancestor must be the merge base.
// Page two omits the potentially large file list on the first page.
export async function requireDescendant(
	repository: string,
	ancestor: string,
	descendant: string,
	token?: string,
) {
	const url = `https://api.github.com/repos/${repository}/compare/${descendant}...${ancestor}?per_page=1&page=2`;
	const response = await request(url, 'application/vnd.github+json', token);
	const comparison = z
		.object({
			status: z.literal('behind'),
			base_commit: z.object({ sha: z.literal(descendant) }),
			merge_base_commit: z.object({ sha: z.literal(ancestor) }),
		})
		.safeParse(await response.json());
	if (!comparison.success) {
		throw new Error(
			`Expected ${descendant} to descend from ${ancestor}; review the release history`,
		);
	}
}

export async function downloadAsset(
	repository: string,
	tag: string,
	item: ReleaseInfo['assets'][number],
) {
	const url = `https://github.com/${repository}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(item.name)}`;
	const bytes = await download(url, item.size);
	const sha256 = digest(bytes);
	if (
		bytes.length !== item.size ||
		(item.digest && item.digest !== `sha256:${sha256}`)
	) {
		throw new Error(
			item.name.endsWith('.zip')
				? 'Release ZIP integrity mismatch'
				: 'Release file integrity mismatch',
		);
	}
	return { bytes, sha256 };
}

export async function downloadNotice(url: string) {
	return normalizeNotice(await download(url, noticeLimit));
}
