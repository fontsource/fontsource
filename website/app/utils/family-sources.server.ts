import {
	listPublishedPackages,
	listRegistryFamilySources,
} from '@fontsource-utils/api';
import { RegistryFamilyDownloadsSchema } from '@fontsource-utils/formats/views';

import { apiOptions } from './api.server';
import { loadRequiredRegistryData } from './registry-request.server';

export async function loadFamilyVersions(id: string, signal: AbortSignal) {
	const packages = await listPublishedPackages({ id }, apiOptions(signal));
	return Object.hasOwn(packages, id) ? packages[id] : undefined;
}

export async function loadFamilySources(id: string, signal?: AbortSignal) {
	const family = await loadRequiredRegistryData(
		listRegistryFamilySources({ id }, apiOptions(signal)),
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
	return family;
}
