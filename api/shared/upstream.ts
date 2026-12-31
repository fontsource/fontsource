import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

const versionsSchema = z.object({
	versions: z.array(z.object({ version: z.string() })),
});
const file = z.object({ name: z.string().min(1) });
const flatSchema = z.object({ files: z.array(file) });
const treeEntry = file.extend({ type: z.string() });
const treeSchema = z.object({
	name: z.string(),
	version: z.string(),
	files: z.array(treeEntry.extend({ files: z.array(treeEntry).optional() })),
});
const descriptorSchema = z.object({
	name: z.string(),
	version: z.string(),
	fontsource: z.unknown().optional(),
	exports: z.looseObject({}).optional(),
});

export class PackageIdentityError extends Error {}

export class UpstreamNotFoundError extends Error {
	constructor(url: string) {
		super(`Upstream resource not found: ${url}`);
		this.name = 'UpstreamNotFoundError';
	}
}

/**
 * Canonical upstream endpoints for metadata, package files, and public CDN URLs.
 */
export const UPSTREAM_URLS = {
	npmDownloads: 'https://api.npmjs.org/downloads/range',
	npmDownloadsPoint: 'https://api.npmjs.org/downloads/point',
	npmRegistry: 'https://registry.npmjs.org',
	jsdelivrPackage: 'https://data.jsdelivr.com/v1/packages/npm',
	jsdelivrStats: 'https://data.jsdelivr.com/v1/stats/packages/npm',
	jsdelivrNpm: 'https://cdn.jsdelivr.net/npm',
	publicApi: 'https://api.fontsource.org',
	publicCdn: 'https://cdn.jsdelivr.net/fontsource',
} as const;

interface CloudflareCacheOptions extends Record<string, unknown> {
	cacheEverything?: boolean;
	cacheTtl?: number;
	cacheTtlByStatus?: Record<string, number>;
}

/**
 * Shared fetch wrapper that applies Cloudflare cache hints and normalizes
 * upstream failures.
 */
const fetchWithCache = async (
	url: string,
	cf?: CloudflareCacheOptions,
): Promise<Response> => {
	const init: (RequestInit & { cf: CloudflareCacheOptions }) | undefined = cf
		? { cf }
		: undefined;
	const response = await fetch(url, init);

	if (!response.ok) {
		if (response.status === 404) {
			throw new UpstreamNotFoundError(url);
		}

		throw new HTTPException(502, {
			message: `Bad Gateway. Failed to fetch ${url}: ${response.status}`,
			cause: response.status,
		});
	}

	return response;
};

/** Fetches an upstream binary with asset-specific cache policy. */
const fetchBinaryBytes = async (url: string): Promise<Uint8Array> =>
	(
		await fetchWithCache(url, {
			cacheEverything: true,
			cacheTtlByStatus: {
				'200-299': 86400,
				404: 60,
				'500-599': 0,
			},
		})
	).bytes();

const packageScope = (isVariable: boolean): string =>
	isVariable ? '@fontsource-variable' : '@fontsource';

const packageName = (id: string, isVariable: boolean): string =>
	`${packageScope(isVariable)}/${id}`;

export const fetchCachedJson = async (
	url: string,
	cacheTtl: number,
): Promise<unknown> =>
	(await fetchWithCache(url, { cacheEverything: true, cacheTtl })).json();

export const fetchPackageVersions = async (
	id: string,
	cacheTtl: number,
	isVariable = false,
): Promise<string[]> => {
	try {
		const payload = await fetchCachedJson(
			`${UPSTREAM_URLS.jsdelivrPackage}/${packageName(id, isVariable)}`,
			cacheTtl,
		);
		return versionsSchema.parse(payload).versions.map(({ version }) => version);
	} catch (error) {
		if (error instanceof UpstreamNotFoundError) {
			return [];
		}
		if (error instanceof SyntaxError || error instanceof z.ZodError) {
			throw new HTTPException(502, {
				message: 'Bad Gateway. Invalid package versions.',
				cause: error,
			});
		}
		throw error;
	}
};

export const fetchPackageFileList = async (
	id: string,
	version: string,
	isVariable = false,
): Promise<Set<string>> => {
	const payload = flatSchema.parse(
		await fetchCachedJson(
			`${UPSTREAM_URLS.jsdelivrPackage}/${packageName(id, isVariable)}@${version}?structure=flat`,
			86400,
		),
	);
	const prefix = `/files/${id}-`;

	const files = new Set<string>();
	for (const { name } of payload.files) {
		if (name.startsWith(prefix)) {
			files.add(name.slice(prefix.length));
		}
	}
	return files;
};

// jsDelivr can cache an error for the flat listing independently of the package tree.
const fetchPackageTreeFiles = async (
	id: string,
	version: string,
	variable: boolean,
) => {
	const name = packageName(id, variable);
	const tree = treeSchema.parse(
		await fetchCachedJson(
			`${UPSTREAM_URLS.jsdelivrPackage}/${name}@${version}`,
			86400,
		),
	);
	const files = new Set<string>();
	if (tree.name === name && tree.version === version) {
		const directory = tree.files.find(
			(entry) => entry.type === 'directory' && entry.name === 'files',
		);
		for (const file of directory?.files ?? []) {
			if (file.type === 'file' && file.name.startsWith(`${id}-`)) {
				files.add(file.name.slice(id.length + 1));
			}
		}
	}
	return files;
};

/** Never advertise legacy URLs from an unavailable or malformed file inventory. */
export const requirePackageFileList = async (
	id: string,
	version: string,
	variable = false,
) => {
	try {
		const files = await fetchPackageFileList(id, version, variable).catch(() =>
			fetchPackageTreeFiles(id, version, variable),
		);
		const asset = variable
			? /^[\w-]+-[a-zA-Z][a-zA-Z0-9]*-(normal|italic)\.woff2$/
			: /^[\w-]+-[1-9]\d*-(normal|italic)\.woff2$/;
		for (const file of files) {
			if (asset.test(file)) {
				return files;
			}
		}
	} catch (error) {
		if (
			error instanceof UpstreamNotFoundError &&
			!(await isPackageVersionPublished(id, version, variable))
		) {
			throw new HTTPException(404, {
				cause: error,
				message: `Unable to resolve version "${version}"`,
			});
		}
	}
	throw new HTTPException(502, {
		message: 'Bad Gateway. Unable to read published package files.',
	});
};

export const isPackageVersionPublished = async (
	id: string,
	version: string,
	isVariable = false,
): Promise<boolean> => {
	try {
		const response = await fetchWithCache(
			`${UPSTREAM_URLS.npmRegistry}/${packageName(id, isVariable)}/${version}`,
			{
				cacheEverything: true,
				cacheTtlByStatus: {
					'200-299': 86400,
					404: 60,
					'500-599': 0,
				},
			},
		);
		await response.body?.cancel();
		return true;
	} catch (error) {
		if (error instanceof UpstreamNotFoundError) {
			return false;
		}
		throw error;
	}
};

export const fetchPackageTarball = async (
	id: string,
	version: string,
	isVariable = false,
): Promise<ReadableStream<Uint8Array<ArrayBuffer>>> => {
	const url = `${UPSTREAM_URLS.npmRegistry}/${packageName(id, isVariable)}/-/${id}-${version}.tgz`;
	const response = await fetchWithCache(url);

	if (!response.body) {
		throw new Error(`Upstream response body was empty: ${url}`);
	}

	return response.body;
};

export const fetchPackageAssetBytes = async (
	id: string,
	version: string,
	file: string,
	isVariable = false,
): Promise<Uint8Array> =>
	fetchBinaryBytes(
		`${UPSTREAM_URLS.jsdelivrNpm}/${packageName(id, isVariable)}@${version}/files/${id}-${file}`,
	);

export const fetchPackageDescriptor = async (
	id: string,
	version: string,
	variable: boolean,
) => {
	const name = packageName(id, variable);
	const response = await fetchWithCache(
		`${UPSTREAM_URLS.npmRegistry}/${name}/${version}`,
		{
			cacheEverything: true,
			cacheTtlByStatus: { '200-299': 86400, 404: 0, '500-599': 0 },
		},
	);
	const descriptor = descriptorSchema.parse(await response.json());
	if (descriptor.name !== name || descriptor.version !== version) {
		throw new PackageIdentityError('Package identity mismatch');
	}
	return descriptor;
};
