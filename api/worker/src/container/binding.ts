import { Container } from '@cloudflare/containers';
import { logger } from '@fontsource-utils/telemetry/logger';

import type {
	BuildVersionFailure,
	BuildVersionRequest,
	BuildVersionResult,
	BuildVersionStatus,
} from '../../../shared/build.ts';
import { getBuildKey, parseBuildResponse } from '../../../shared/build.ts';
import { getBuilderStartupEnv } from '../env.ts';
import { fetchPackageAssets } from '../features/metadata/packages/output.ts';

// Resolve once per cold ZIP, not once per poll. A failed optional lookup must
// not prevent an npm download or suppress warming an older package.
async function buildInputs(
	bucket: R2Bucket,
	request: BuildVersionRequest,
	ready: Promise<unknown>,
): Promise<BuildVersionRequest> {
	if (request.mode !== 'download') {
		return request;
	}
	// A slow sibling cannot hold up the ZIP or discard the other hint.
	const deadline = ready.then(() => undefined);
	const prepared = async (version: string | undefined, variable: boolean) => {
		try {
			const assets = await Promise.race([
				fetchPackageAssets(bucket, request.id, version, variable),
				deadline,
			]);
			return Boolean(assets?.getFiles?.());
		} catch {
			return false;
		}
	};
	const [fixed, variable] = await Promise.all([
		prepared(request.staticVersion, false),
		prepared(request.variableVersion, true),
	]);
	return { ...request, prepared: { static: fixed, variable } };
}

const BUILD_TIMEOUT_MS = 10 * 60_000;

export const readBuildErrorMessage = async (
	response: Response,
): Promise<string> => {
	const fallback = response.statusText;
	const body = await response.text();

	if (!body) {
		return fallback;
	}

	try {
		const payload: unknown = JSON.parse(body);
		if (payload && typeof payload === 'object') {
			if ('error' in payload && typeof payload.error === 'string') {
				return payload.error;
			}
			if ('message' in payload && typeof payload.message === 'string') {
				return payload.message;
			}
		}
		return body;
	} catch {
		return body;
	}
};

/**
 * Named container binding used to build one exact font version on demand.
 */
export class ArtifactBuilder extends Container<Env> {
	override defaultPort = 3000;
	override sleepAfter = '1s';
	override enableInternet = true;
	// The binding name is the build key, so each Durable Object owns one job.
	private activeBuild?: Promise<BuildVersionResult>;
	private failedBuild?: BuildVersionFailure;

	override async onActivityExpired(): Promise<void> {
		if (this.activeBuild === undefined) {
			await this.destroy();
		}
	}

	private async executeBuild(
		request: BuildVersionRequest,
	): Promise<BuildVersionResult> {
		try {
			// Pass only the R2 credentials/config that the container needs to upload
			// the built artifacts directly.
			const ready = this.startAndWaitForPorts({
				startOptions: { envVars: getBuilderStartupEnv(this.env) },
			});
			const [payload] = await Promise.all([
				buildInputs(this.env.FONTS, request, ready),
				ready,
			]);

			const startedAt = Date.now();
			const response = await this.containerFetch(
				`http://localhost:${this.defaultPort}/build-version`,
				{
					method: 'POST',
					headers: {
						'Content-Type': 'application/json',
					},
					body: JSON.stringify(payload),
					signal: AbortSignal.timeout(BUILD_TIMEOUT_MS),
				},
			);

			if (!response.ok) {
				const error = await readBuildErrorMessage(response);
				if (response.status >= 500) {
					logger.error(new Error('Artifact build failed'), {
						operation: 'artifact.build',
						mode: request.mode,
						status: response.status,
						durationMs: Date.now() - startedAt,
						uploadStatus:
							Number(response.headers.get('X-Upload-Status')) || undefined,
					});
				}
				return {
					state: 'failed',
					buildKey: getBuildKey(request),
					status: response.status,
					error,
				};
			}

			return parseBuildResponse(await response.json(), getBuildKey(request));
		} catch (error) {
			const buildKey = getBuildKey(request);
			logger.error(error, {
				operation: 'container.execute',
				mode: request.mode,
				status: 502,
			});
			const message = error instanceof Error ? error.message : String(error);
			return {
				state: 'failed',
				buildKey,
				status: 502,
				error: `Bad Gateway. Artifact build failed for ${buildKey}: ${message}`,
			};
		} finally {
			// The one-shot image has no cleanup left after its response is consumed.
			// destroy() avoids waiting through the SIGTERM grace period used by stop().
			try {
				await this.destroy();
			} catch {
				logger.warn('Failed to destroy completed container', {
					operation: 'container.destroy',
					mode: request.mode,
				});
			}
		}
	}

	private getOrStartBuild(
		request: BuildVersionRequest,
	): Promise<BuildVersionResult> {
		if (this.activeBuild !== undefined) {
			return this.activeBuild;
		}

		const build = this.executeBuild(request).finally(() => {
			if (this.activeBuild === build) {
				this.activeBuild = undefined;
			}
		});
		this.activeBuild = build;
		return build;
	}

	async buildVersion(
		request: BuildVersionRequest,
	): Promise<BuildVersionResult> {
		return await this.getOrStartBuild(request);
	}

	async startBuild(request: BuildVersionRequest): Promise<BuildVersionStatus> {
		if (this.failedBuild) {
			// Report the failure once; a later request can retry the cold build.
			const failure = this.failedBuild;
			this.failedBuild = undefined;
			return failure;
		}

		const buildKey = getBuildKey(request);
		if (this.activeBuild !== undefined) {
			return {
				state: 'building',
				buildKey,
			};
		}

		const build = this.getOrStartBuild(request).then((result) => {
			if (result.state === 'failed') {
				this.failedBuild = result;
			}
			return result;
		});
		this.ctx.waitUntil(build);

		return {
			state: 'building',
			buildKey,
		};
	}
}
