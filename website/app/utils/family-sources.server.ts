import {
	getRegistryFamily,
	listRegistryFamilySources,
} from '@fontsource-utils/api';
import { RegistryFamilyDownloadsSchema } from '@fontsource-utils/formats/views';
import { logger } from '@fontsource-utils/telemetry/logger';

import { apiOptions } from './api.server';
import {
	getResponseStatus,
	isAbortError,
	loadRequiredRegistryData,
} from './registry-request.server';

export async function loadFamilySources(id: string, signal?: AbortSignal) {
	const options = apiOptions(signal);
	let usedFallback = false;
	// Older Workers have the same originals and license on the family record.
	// Only a 404 should retry there, never an outage or a cancelled request.
	const request = listRegistryFamilySources({ id }, options).catch(
		(error: unknown) => {
			if (
				signal?.aborted ||
				isAbortError(error) ||
				getResponseStatus(error) !== 404
			) {
				throw error;
			}
			usedFallback = true;
			return getRegistryFamily({ id }, options);
		},
	);
	const family = await loadRequiredRegistryData(
		request,
		signal,
		'Font registry record',
	);
	if (
		!RegistryFamilyDownloadsSchema.safeParse(family).success ||
		family.id !== id
	) {
		throw new Response('Invalid font registry record.', {
			status: 503,
			statusText: 'Service Unavailable',
		});
	}
	if (usedFallback) {
		logger.info('Loaded sources from the full family record', {
			operation: 'registry.sources.fallback',
		});
	}
	return family;
}
