import { z } from 'zod';

import type { ArtifactBuilder } from './container/binding.ts';

// A binding by Worker name doesn't infer the Durable Object's RPC methods.
declare global {
	namespace Cloudflare {
		interface Env {
			ARTIFACT_BUILDER: DurableObjectNamespace<ArtifactBuilder>;
		}
	}
}

const builderStartupEnvSchema = z.object({
	R2_S3_ENDPOINT: z.string(),
	FONTS_BUCKET_NAME: z.string(),
	R2_ACCESS_KEY_ID: z.string(),
	R2_SECRET_ACCESS_KEY: z.string(),
});

type BuilderStartupEnv = z.infer<typeof builderStartupEnvSchema>;

export interface AppEnv {
	Bindings: Env;
}

export const parseEnv = (env: Partial<Env>): void => {
	for (const binding of [
		'METADATA',
		'FONTS',
		'REGISTRY',
		'ARTIFACT_BUILDER',
		'STATS',
		'STATS_QUEUE',
	] as const) {
		if (env[binding] === undefined) {
			throw new Error(`Missing Worker binding: ${binding}`);
		}
	}
};

/**
 * The container only needs the direct R2 upload settings. Keep that selection in
 * one place so the Worker/container bridge does not hand-roll the same object.
 */
export const getBuilderStartupEnv = (env: Env): BuilderStartupEnv =>
	builderStartupEnvSchema.parse(env);
