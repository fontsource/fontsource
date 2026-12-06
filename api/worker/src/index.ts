import { app } from './app.ts';

export { ArtifactBuilder } from './container/binding.ts';

import { METADATA_CRON, STATS_CRON } from './constants.ts';
import { parseEnv } from './env.ts';
import {
	refreshAxisRegistry,
	refreshCatalog,
	refreshPublishedPackages,
} from './features/metadata/refresh.ts';
import {
	consumeStatsQueue,
	type StatsQueueMessage,
	scheduleStatsRefresh,
} from './features/metadata/stats/ingest.ts';

/**
 * Worker entrypoint.
 *
 * `fetch` serves the public API/CDN surface, `scheduled` refreshes metadata and
 * enqueues stats packages, and `queue` persists provider data.
 */
const worker = {
	fetch: async (
		request: Request,
		env: Env,
		ctx: ExecutionContext,
	): Promise<Response> => {
		parseEnv(env);
		return app.fetch(request, env, ctx);
	},

	scheduled: async (
		event: ScheduledController,
		env: Env,
		_ctx: ExecutionContext,
	): Promise<void> => {
		parseEnv(env);

		if (event.cron === STATS_CRON) {
			await scheduleStatsRefresh(env);
			return;
		}

		if (event.cron === METADATA_CRON) {
			await Promise.all([
				refreshCatalog(env),
				refreshAxisRegistry(env),
				refreshPublishedPackages(env),
			]);
		}
	},

	queue: async (
		batch: MessageBatch<StatsQueueMessage>,
		env: Env,
		_ctx: ExecutionContext,
	): Promise<void> => {
		parseEnv(env);
		await consumeStatsQueue(batch, env);
	},
} satisfies ExportedHandler<Env, StatsQueueMessage>;

export default worker;
