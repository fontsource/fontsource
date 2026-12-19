import { app } from './app.ts';

export { ArtifactBuilder } from './container/binding.ts';

import { STATS_CRON } from './constants.ts';
import { parseEnv } from './env.ts';
import {
	consumeStatsQueue,
	type StatsQueueMessage,
	scheduleStatsRefresh,
} from './features/metadata/stats/ingest.ts';

/**
 * Worker entrypoint.
 *
 * `fetch` serves the public API/CDN surface, `scheduled` enqueues stats packages, and `queue` persists provider data.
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
