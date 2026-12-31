import { sha256 } from '@fontsource-utils/formats/content';
import {
	publishedFamilies,
	publishedPackages,
} from '@fontsource-utils/registry/testing/publication';
import './network.ts';
import {
	applyD1Migrations,
	createExecutionContext,
	reset,
	waitOnExecutionContext,
} from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, onTestFinished, vi } from 'vitest';

import {
	type BuildVersionRequest,
	type BuildVersionResult,
	type BuildVersionStatus,
	getBuildKey,
} from '../shared/build.ts';
import { KV_KEYS } from '../worker/src/constants.ts';
import worker from '../worker/src/index.ts';
import {
	historicalCatalog,
	testAxisRegistry,
	testCatalog,
} from './fixtures/metadata.ts';

export const testEnv = env;
const artifactBuilder = testEnv.ARTIFACT_BUILDER;
afterEach(() => {
	testEnv.ARTIFACT_BUILDER = artifactBuilder;
});

export async function dispatch(path: string, init?: RequestInit) {
	const request = new Request(new URL(path, 'https://fontsource.test'), init);
	const ctx = createExecutionContext();
	const response = await worker.fetch(request, testEnv, ctx);
	await waitOnExecutionContext(ctx);
	return response;
}

export const jsonSnapshot = async (path: string) => {
	const response = await dispatch(path);
	const body = await response.json();
	return { status: response.status, headers: serializeHeaders(response), body };
};

export const textSnapshot = async (path: string) => {
	const response = await dispatch(path);
	const body = await response.text();
	return { status: response.status, headers: serializeHeaders(response), body };
};

export const setupWorkerTest = async (): Promise<void> => {
	await reset();
	builder.buildVersion.mockReset();
	builder.startBuild.mockReset();
	testEnv.ARTIFACT_BUILDER = {
		getByName: () => builder,
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: only the two RPC methods are available without a running container.
	} as unknown as Env['ARTIFACT_BUILDER'];
	await applyD1Migrations(testEnv.STATS, testEnv.TEST_MIGRATIONS);
	await seedMetadata(testEnv);
};

// Pin dates without sleeping through provider rate limits.
export function mockWorkerClock(now: Date) {
	vi.useFakeTimers({ now, toFake: ['Date'] });
	const wait = vi.spyOn(scheduler, 'wait').mockResolvedValue();
	onTestFinished(() => {
		wait.mockRestore();
		vi.useRealTimers();
	});
}

const serializeHeaders = (response: Response): Record<string, string> => {
	const result: Record<string, string> = {};
	const cacheControl = response.headers.get('Cache-Control');
	const cdnCacheControl = response.headers.get('CDN-Cache-Control');
	const edgeCacheControl = response.headers.get('Cloudflare-CDN-Cache-Control');
	const contentDisposition = response.headers.get('Content-Disposition');
	const contentType = response.headers.get('Content-Type');
	const etag = response.headers.get('ETag');
	const location = response.headers.get('Location');
	const lastModified = response.headers.get('Last-Modified');

	if (cacheControl) {
		result.cacheControl = cacheControl;
	}
	if (cdnCacheControl) {
		result.cdnCacheControl = cdnCacheControl;
	}
	if (edgeCacheControl) {
		result.edgeCacheControl = edgeCacheControl;
	}
	if (contentDisposition) {
		result.contentDisposition = contentDisposition;
	}
	if (contentType) {
		result.contentType = contentType;
	}
	if (etag) {
		result.etag = '<etag>';
	}
	if (location) {
		result.location = location;
	}
	if (lastModified) {
		result.lastModified = '<last-modified>';
	}

	return result;
};

export async function seedCatalog(
	data: typeof testCatalog,
	versions: Record<
		string,
		{ static?: string; variable?: string }
	> = publishedPackages,
) {
	const body = JSON.stringify(data);
	const catalog = sha256(body);
	await testEnv.REGISTRY.put(`views/sha256/${catalog}`, body);
	await testEnv.METADATA.put(
		KV_KEYS.publishedPackages,
		JSON.stringify(versions),
		{ metadata: { catalog } },
	);
}

const seedMetadata = async (env: Env): Promise<void> => {
	const revision = '1'.repeat(40);
	await env.REGISTRY.put(
		'current.json',
		JSON.stringify({ schemaVersion: 1, registryRevision: revision }),
	);
	await env.REGISTRY.put(
		`snapshots/${revision}/api/families.json`,
		JSON.stringify(publishedFamilies),
	);
	await seedCatalog(testCatalog);
	await env.METADATA.put(KV_KEYS.catalog, JSON.stringify(historicalCatalog));
	await env.REGISTRY.put(
		`snapshots/${revision}/api/axes.json`,
		JSON.stringify(testAxisRegistry),
	);
};

export const seedStats = async (env: Env): Promise<void> => {
	await env.STATS.batch([
		env.STATS.prepare(
			`INSERT INTO stats_packages
				(package_name, family_id, kind, active, npm_monthly, jsdelivr_monthly)
			VALUES
				('@fontsource/abel', 'abel', 'static', 1, 7, 15),
				('fontsource-abel', 'abel', 'legacy', 1, 3, 5),
				('fontsource-abel-inactive', 'abel', 'legacy', 0, 1000, 1000),
				('@fontsource/recursive', 'recursive', 'static', 1, 5, 10),
				('@fontsource-variable/recursive', 'recursive', 'variable', 1, 10, 15)`,
		),
		env.STATS.prepare(
			`INSERT INTO stats_periods (package_name, provider, year, total)
			VALUES
				('@fontsource/abel', 'npm', 2025, 30),
				('@fontsource/abel', 'npm', 2026, 40),
				('@fontsource/abel', 'jsdelivr', 2026, 150),
				('fontsource-abel', 'npm', 2026, 30),
				('fontsource-abel', 'jsdelivr', 2026, 50),
				('fontsource-abel-inactive', 'npm', 2026, 1000),
				('fontsource-abel-inactive', 'jsdelivr', 2026, 1000),
				('@fontsource/recursive', 'npm', 2026, 50),
				('@fontsource/recursive', 'jsdelivr', 2026, 100),
				('@fontsource-variable/recursive', 'npm', 2026, 100),
				('@fontsource-variable/recursive', 'jsdelivr', 2026, 150)`,
		),
	]);
};

export function mockBuiltFiles(files: Record<string, Uint8Array>) {
	builder.buildVersion.mockImplementation(async (request) => {
		for (const [key, bytes] of Object.entries(files)) {
			await testEnv.FONTS.put(key, bytes);
		}
		return { state: 'ready', buildKey: getBuildKey(request) };
	});
}

export function mockBuildFailure(method: 'startBuild' | 'buildVersion') {
	builder[method].mockImplementation(async (request: BuildVersionRequest) => ({
		state: 'failed' as const,
		buildKey: getBuildKey(request),
		status: 502,
		error: 'Artifact build failed',
	}));
}

export const builder = {
	buildVersion: vi.fn(
		async (request: BuildVersionRequest): Promise<BuildVersionResult> => ({
			state: 'ready',
			buildKey: getBuildKey(request),
		}),
	),
	startBuild: vi.fn(
		async (request: BuildVersionRequest): Promise<BuildVersionStatus> => ({
			state: 'building',
			buildKey: getBuildKey(request),
		}),
	),
};
