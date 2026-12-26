import { waitUntil } from 'cloudflare:workers';
import { getConsoleSink } from '@logtape/logtape';
import { PostHog } from 'posthog-node';

import { configureLogger } from './logger.ts';
import { posthogHost, posthogProjectToken } from './posthog.ts';

const deliveryFailed = () => console.error('Could not report Worker error');

async function report(error: Error, properties: Record<string, unknown>) {
	const client = new PostHog(posthogProjectToken, {
		host: posthogHost,
		flushInterval: 0,
		requestTimeout: 5000,
		fetchRetryCount: 1,
		disableGeoip: true,
	});
	client.on('error', deliveryFailed);
	await client.captureExceptionImmediate(error, {
		properties: {
			source: 'api-worker',
			...properties,
			$process_person_profile: false,
		},
	});
}

// Match the Node JSON formatter without stringifying the Worker record.
export const logger = configureLogger(
	getConsoleSink({
		formatter: (record) => [
			{
				...record.properties,
				level: record.level === 'warning' ? 'WARN' : record.level.toUpperCase(),
				message: record.rawMessage,
			},
		],
	}),
	(error, fields) => {
		if (import.meta.env.PROD) {
			waitUntil(report(error, fields).catch(deliveryFailed));
		}
	},
);
