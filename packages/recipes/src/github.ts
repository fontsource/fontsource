import { posix } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { sha256 as digest } from '@fontsource-utils/formats/content';
import { RevisionSchema } from '@fontsource-utils/formats/registry';
import { z } from 'zod';

import { lockSchema, type Recipe, type ReleaseLock } from './recipe.ts';

const releaseSchema = z.object({
	url: z.string(),
	tag_name: lockSchema.shape.tag,
	published_at: lockSchema.shape.published,
	assets: z.array(
		z.object({
			name: z.string(),
			size: z.int().nonnegative(),
			digest: z.string().nullish(),
		}),
	),
});

async function get(url: string, accept = 'application/vnd.github+json') {
	const response = await fetch(url, {
		headers: { Accept: accept },
		// Release downloads redirect to storage. Do not follow repository transfers.
		redirect: url.startsWith('https://github.com/') ? 'follow' : 'error',
		signal: AbortSignal.timeout(60_000),
	});
	if (!response.ok) {
		throw new Error(`${url}: HTTP ${response.status}`);
	}
	return response;
}

async function download(url: string, limit: number) {
	const response = await get(url, 'application/octet-stream');
	const chunks: Uint8Array[] = [];
	let size = 0;
	for await (const chunk of response.body ?? []) {
		size += chunk.byteLength;
		if (size > limit) {
			throw new Error(`${url}: download exceeds size limit`);
		}
		chunks.push(chunk);
	}
	return Buffer.concat(chunks);
}

export async function resolveRelease(
	{ repository, asset }: Recipe,
	previous: ReleaseLock | undefined,
	pinned: string | undefined,
) {
	const api = `https://api.github.com/repos/${repository}`;
	const ref = pinned ? `tags/${encodeURIComponent(pinned)}` : 'latest';
	const response = await get(`${api}/releases/${ref}`);
	const {
		url: releaseUrl,
		tag_name: tag,
		published_at: published,
		assets,
	} = releaseSchema.parse(await response.json());
	if (!releaseUrl.toLowerCase().startsWith(`${api}/releases/`.toLowerCase())) {
		throw new Error(`Release repository differs from ${repository}`);
	}
	if (pinned && tag !== pinned) {
		throw new Error(`Expected tag ${pinned}, got ${tag}`);
	}
	if (previous && tag !== previous.tag) {
		// Font release tags need not be semver. Never infer order from their spelling.
		if (Date.parse(published) <= Date.parse(previous.published)) {
			throw new Error(`Refusing an older or simultaneous release: ${tag}`);
		}
	}
	const matches = assets.filter(
		({ name }) =>
			lockSchema.shape.asset.safeParse(name).success &&
			posix.matchesGlob(name, asset),
	);
	if (matches.length !== 1) {
		throw new Error(
			`${repository}@${tag}: expected one ZIP matching ${asset}, found ${matches.length}`,
		);
	}
	const zip = matches[0];
	if (!zip.size || zip.size > 128 * 1024 * 1024) {
		throw new Error('Release ZIP must be nonempty and at most 128 MiB');
	}

	// target_commitish can be a moving branch. Resolve the actual release tag.
	const commit = await get(
		`${api}/commits/${encodeURIComponent(`refs/tags/${tag}`)}`,
		'application/vnd.github.sha',
	);
	const revision = RevisionSchema.parse((await commit.text()).trim());
	const url = `https://github.com/${repository}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(zip.name)}`;
	const bytes = await download(url, zip.size);
	const sha256 = digest(bytes);
	if (
		bytes.length !== zip.size ||
		(zip.digest && zip.digest !== `sha256:${sha256}`)
	) {
		throw new Error('Release ZIP integrity mismatch');
	}
	const lock = {
		repository,
		tag,
		published,
		revision,
		asset: zip.name,
		sha256,
	};
	if (
		previous?.tag === tag &&
		!isDeepStrictEqual(previous, { ...lock, originals: previous.originals })
	) {
		throw new Error(
			`Locked release ${repository}@${tag} changed; check the tag and ZIP before proceeding`,
		);
	}
	return { bytes, lock };
}

export function noticeUrl(
	repository: string,
	revision: string,
	license: string,
) {
	return `https://raw.githubusercontent.com/${repository}/${revision}/${license}`;
}

export async function verifyNotice(url: string, license: Uint8Array) {
	if (!(await download(url, 1024 * 1024)).equals(license)) {
		throw new Error(`Bundled license differs from ${url}`);
	}
}
