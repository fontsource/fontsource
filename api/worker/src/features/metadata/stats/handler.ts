import type { Context } from 'hono';
import type { z } from 'zod';

import { buildStatsResponse } from '../../../../../shared/stats.ts';
import { CACHE_POLICIES } from '../../../constants.ts';
import type { AppEnv } from '../../../env.ts';
import type { StatsBadgeMetricSchema } from '../../../schemas/metadata.ts';
import { notFound } from '../../../utils/errors.ts';
import { getPublishedPackages } from '../store.ts';
import { getStats, getStatsTotal } from './repository.ts';

const compactNumber = new Intl.NumberFormat('en', {
	notation: 'compact',
	maximumFractionDigits: 2,
});

/**
 * Lists `/stats`.
 */
export const listStats = async (c: Context<AppEnv>): Promise<Response> =>
	c.json(await getStats(c.env), 200, CACHE_POLICIES.stats);

/**
 * Returns a Shields-compatible aggregate stats badge.
 */
export const getStatsBadge = async (
	c: Context<AppEnv>,
	metric: z.infer<typeof StatsBadgeMetricSchema>,
): Promise<Response> => {
	const npm = metric.startsWith('npm-');
	const monthly = metric.endsWith('-monthly');
	const total = await getStatsTotal(c.env, npm ? 'npm' : 'jsdelivr', monthly);

	return c.json(
		{
			schemaVersion: 1,
			label: npm ? 'downloads' : 'jsDelivr',
			message: `${compactNumber.format(total)}${monthly ? '/month' : ''}`,
			color: npm ? 'brightgreen' : 'ff5627',
		},
		200,
		CACHE_POLICIES.stats,
	);
};

/**
 * Returns `/stats/:id`.
 */
export const getFontStats = async (
	c: Context<AppEnv>,
	id: string,
): Promise<Response> => {
	const font = (await getPublishedPackages(c))[id];
	if (!font) {
		throw notFound('Not Found. Font does not exist.');
	}

	const stats = await getStats(c.env, id);
	return c.json(
		buildStatsResponse(stats[id], Boolean(font.variable)),
		200,
		CACHE_POLICIES.stats,
	);
};
