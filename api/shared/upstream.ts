import {
	matchesPackageScope,
	PackageOutputSchema,
} from '@fontsource-utils/registry/package-output';
import { hasPackageManifest } from '@fontsource-utils/registry/published-packages';
import { HTTPException } from 'hono/http-exception';

interface JsDelivrPackageResponse {
	versions?: Array<{ version: string }>;
}

interface JsDelivrFlatResponse {
	files?: Array<{ name: string }>;
}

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
	publishedPackages:
		'https://raw.githubusercontent.com/fontsource/font-files/main/metadata/published.json',
	catalog:
		'https://raw.githubusercontent.com/fontsource/font-files/main/metadata/fontsource.json',
	axisRegistry:
		'https://raw.githubusercontent.com/fontsource/font-files/main/metadata/axis-registry.json',
	npmDownloads: 'https://api.npmjs.org/downloads/range',
	npmDownloadsPoint: 'https://api.npmjs.org/downloads/point',
	npmRegistry: 'https://registry.npmjs.org',
	jsdelivrPackage: 'https://data.jsdelivr.com/v1/packages/npm',
	jsdelivrStats: 'https://data.jsdelivr.com/v1/stats/packages/npm',
	jsdelivrNpm: 'https://cdn.jsdelivr.net/npm',
	publicApi: 'https://api.fontsource.org',
	publicCdn: 'https://cdn.jsdelivr.net/fontsource',
} as const;

interface CloudflareCacheOptions {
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
	const init = cf ? ({ cf } as RequestInit) : undefined;
	const response = await fetch(url, init);

	if (!response.ok) {
		if (response.status === 404) {
			throw new UpstreamNotFoundError(url);
		}

		throw new HTTPException(502, {
			message: `Bad Gateway. Failed to fetch ${url}: ${response.status}`,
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

export const fetchCachedJson = async <T>(
	url: string,
	cacheTtl: number,
): Promise<T> =>
	(await (
		await fetchWithCache(url, {
			cacheEverything: true,
			cacheTtl,
		})
	).json()) as T;

export const fetchPackageVersions = async (
	id: string,
	cacheTtl: number,
	isVariable = false,
): Promise<string[]> => {
	let payload: JsDelivrPackageResponse;
	try {
		payload = await fetchCachedJson<JsDelivrPackageResponse>(
			`${UPSTREAM_URLS.jsdelivrPackage}/${packageName(id, isVariable)}`,
			cacheTtl,
		);
	} catch (error) {
		if (error instanceof UpstreamNotFoundError) {
			return [];
		}
		throw error;
	}

	return (payload.versions ?? []).map((item) => item.version);
};

export const fetchPackageFileList = async (
	id: string,
	version: string,
	isVariable = false,
): Promise<Set<string>> => {
	const payload = await fetchCachedJson<JsDelivrFlatResponse>(
		`${UPSTREAM_URLS.jsdelivrPackage}/${packageName(id, isVariable)}@${version}?structure=flat`,
		86400,
	);
	const prefix = `/files/${id}-`;

	return new Set(
		(payload.files ?? [])
			.map((item) => item.name)
			.filter((name) => name.startsWith(prefix))
			.map((name) => name.slice(prefix.length)),
	);
};

// jsDelivr can cache an error for the flat listing independently of the package tree.
const fetchPackageTreeFiles = async (
	id: string,
	version: string,
	variable: boolean,
) => {
	const name = packageName(id, variable);
	const tree = await fetchCachedJson<{
		name: string;
		version: string;
		files: {
			name: string;
			type: string;
			files?: { name: string; type: string }[];
		}[];
	}>(`${UPSTREAM_URLS.jsdelivrPackage}/${name}@${version}`, 86400);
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

// Only absent or historical scopes lack a manifest. Never turn a failed
// v6 lookup into permission to guess filenames from the legacy catalog.
export const fetchPackageOutput = async (
	id: string,
	version: string | undefined,
	isVariable: boolean,
) => {
	if (!version || !hasPackageManifest(version)) {
		return;
	}
	const url = `${UPSTREAM_URLS.jsdelivrNpm}/${packageName(id, isVariable)}@${version}/manifest.json`;
	try {
		const parsed = PackageOutputSchema.safeParse(
			await fetchCachedJson<unknown>(url, 86400),
		);
		if (!parsed.success || !matchesPackageScope(parsed.data, id, isVariable)) {
			throw new HTTPException(502, {
				message: 'Bad Gateway. Invalid package output manifest.',
			});
		}
		return parsed.data;
	} catch (error) {
		if (error instanceof UpstreamNotFoundError) {
			if (!(await isPackageVersionPublished(id, version, isVariable))) {
				throw new HTTPException(404, {
					message: `Unable to resolve version "${version}"`,
				});
			}
			throw new HTTPException(502, {
				message: 'Bad Gateway. Package output manifest is unavailable.',
			});
		}
		if (error instanceof HTTPException) {
			throw error;
		}
		throw new HTTPException(502, {
			message: 'Bad Gateway. Unable to read package output manifest.',
		});
	}
};
