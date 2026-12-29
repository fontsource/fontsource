import {
	createExecutionContext,
	createMessageBatch,
	createScheduledController,
	getQueueResult,
} from 'cloudflare:test';
import { publishedPackages } from '@fontsource-utils/registry/testing/publication';
import { beforeEach, describe, expect, it } from 'vitest';

import legacyFontIds from '../shared/legacy-fonts.json';
import { STATS_CRON } from '../worker/src/constants.ts';
import type { StatsQueueMessage } from '../worker/src/features/metadata/stats/ingest.ts';
import { fetchNpmDownloads } from '../worker/src/features/metadata/stats/providers.ts';
import {
	getStatsRefreshPlan,
	markStatsPackageInactive,
	seedStatsPackages,
} from '../worker/src/features/metadata/stats/repository.ts';
import worker from '../worker/src/index.ts';
import {
	dispatch,
	mockWorkerClock,
	setupWorkerTest,
	testEnv,
} from './helpers.ts';
import { mockUpstreamResponses } from './network.ts';

const processQueueMessage = async (packageName = '@fontsource/abel') => {
	const batch = createMessageBatch<StatsQueueMessage>('fontsource-stats', [
		{
			id: 'message-1',
			timestamp: new Date(),
			body: { packageName },
			attempts: 1,
		},
	]);
	const ctx = createExecutionContext();
	await worker.queue(batch, testEnv, ctx);
	return getQueueResult(batch, ctx);
};

describe('download stats ingestion', () => {
	beforeEach(async () => {
		mockWorkerClock(new Date('2026-07-12T00:00:00.000Z'));
		await setupWorkerTest();
	});

	it('seeds the complete package set from the daily cron', async () => {
		await worker.scheduled(
			createScheduledController({
				cron: STATS_CRON,
				scheduledTime: new Date('2026-07-12T00:15:00.000Z'),
			}),
			testEnv,
			createExecutionContext(),
		);

		const state = await testEnv.STATS.prepare(
			`SELECT COUNT(*) AS packages, SUM(active) AS active
			FROM stats_packages`,
		).first<{ packages: number; active: number }>();
		const packageCount =
			Object.values(publishedPackages).reduce(
				(count, versions) => count + Object.keys(versions).length,
				0,
			) + legacyFontIds.length;

		expect(state).toEqual({ packages: packageCount, active: packageCount });
	});

	it('keeps refreshed packages in the daily plan while others need backfill', async () => {
		await seedStatsPackages(testEnv, publishedPackages);
		await processQueueMessage();
		await markStatsPackageInactive(testEnv, 'fontsource-abel');

		const { packageNames } = await getStatsRefreshPlan(testEnv);
		expect(packageNames).toContain('@fontsource/abel');
		expect(packageNames).toContain('fontsource-abeezee');
		expect(packageNames).not.toContain('fontsource-abel');
	});

	it('stores a complete package refresh idempotently', async () => {
		await seedStatsPackages(testEnv, publishedPackages);
		const firstResult = await processQueueMessage();
		const secondResult = await processQueueMessage();

		const response = await dispatch('/v1/stats/abel');
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			static: {
				npmDownloadMonthly: 42,
				npmDownloadTotal: 558,
				jsDelivrHitsMonthly: 20,
				jsDelivrHitsTotal: 400,
			},
			total: {
				npmDownloadMonthly: 42,
				npmDownloadTotal: 558,
				jsDelivrHitsMonthly: 20,
				jsDelivrHitsTotal: 400,
			},
		});
		expect([firstResult, secondResult]).toMatchObject([
			{ explicitAcks: ['message-1'], retryMessages: [] },
			{ explicitAcks: ['message-1'], retryMessages: [] },
		]);
	});

	it('retries the package message after an upstream failure', async () => {
		await seedStatsPackages(testEnv, publishedPackages);
		mockUpstreamResponses({
			'https://api.npmjs.org/downloads/point/last-month/%40fontsource%2Fabel':
				new Response('{}', { status: 500 }),
		});
		const result = await processQueueMessage();

		expect(result).toMatchObject({
			explicitAcks: [],
			retryMessages: [{ msgId: 'message-1' }],
		});
	});

	it('rejects silently truncated npm ranges', async () => {
		mockUpstreamResponses({
			'https://api.npmjs.org/downloads/range/2026-01-01:2026-07-12/%40fontsource%2Fabel':
				new Response(
					JSON.stringify({
						downloads: [{ day: '2026-01-01', downloads: 1 }],
					}),
				),
		});

		await expect(
			fetchNpmDownloads('@fontsource/abel', 2026, '2026-01-01', '2026-07-12'),
		).rejects.toThrow(
			'Incomplete npm stats range for @fontsource/abel: 2026-01-01:2026-07-12',
		);
	});
});
