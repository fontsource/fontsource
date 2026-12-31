import { logger } from '@fontsource-utils/telemetry/logger';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

import {
	BuildRequestSchema,
	type BuildVersionRequest,
	getBuildKey,
	UploadError,
} from '../shared/build.ts';
import { UpstreamNotFoundError } from '../shared/upstream.ts';

const PORT = 3000;

type ArtifactBuilder = (request: BuildVersionRequest) => Promise<number>;

const defaultArtifactBuilder: ArtifactBuilder = async (request) => {
	const { buildArtifacts } = await import('./src/artifacts.ts');
	return buildArtifacts(request);
};

const errorStatus = (error: unknown): ContentfulStatusCode =>
	error instanceof HTTPException
		? error.status
		: error instanceof UpstreamNotFoundError
			? 404
			: 500;

export const createContainerApp = (
	buildArtifacts: ArtifactBuilder = defaultArtifactBuilder,
) => {
	const app = new Hono();
	let buildStarted = false;

	app.get('/health', (c) => c.json({ status: 200 }));

	app.post('/build-version', async (c) => {
		const startedAt = Date.now();
		let payload: BuildVersionRequest | undefined;

		try {
			if (buildStarted) {
				throw new HTTPException(409, {
					message: 'This container instance already accepted a build.',
				});
			}
			buildStarted = true;

			const request = BuildRequestSchema.safeParse(await c.req.json());
			if (!request.success) {
				throw new Error('Invalid request payload. Expected JSON body.');
			}

			payload = request.data;
			const buildKey = getBuildKey(payload);
			const artifactCount = await buildArtifacts(payload);

			logger.info('Artifacts ready', {
				operation: 'artifact.build',
				buildKey,
				artifactCount,
				durationMs: Date.now() - startedAt,
			});

			return c.json({ state: 'ready', buildKey });
		} catch (error) {
			// The Worker owns failure reporting, including failures before the container starts.
			if (error instanceof UploadError) {
				c.header('X-Upload-Status', String(error.status));
			}
			return c.json(
				{
					state: 'failed',
					buildKey: payload ? getBuildKey(payload) : 'unknown',
					error: error instanceof Error ? error.message : String(error),
				},
				errorStatus(error),
			);
		}
	});

	app.notFound((c) => {
		return c.json({ status: 404, error: 'Not Found.' }, 404);
	});

	return app;
};

if (import.meta.main) {
	serve({ fetch: createContainerApp().fetch, port: PORT });
}
