import { resolveFontPackages } from '@fontsource-utils/api';
import { logger } from '@fontsource-utils/telemetry/logger';
import type { ActionFunctionArgs } from 'react-router';

import { MAX_FONT_SET_SIZE } from '@/features/projects/model';
import { resolveFontSetFamily } from '@/features/projects/resolveFontSetFamily';
import { apiOptions } from '@/utils/api.server';
import {
	getResponseStatus,
	isAbortError,
} from '@/utils/registry-request.server';

const familyIdPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_FAMILY_ID_LENGTH = 96;

export const action = async ({
	request,
}: Pick<ActionFunctionArgs, 'request'>) => {
	if (request.method !== 'POST') {
		return Response.json({ error: 'Method not allowed' }, { status: 405 });
	}

	const formData = await request.formData();
	const requestId = String(formData.get('requestId') ?? '');
	const submittedIds = formData
		.getAll('fontId')
		.filter((value): value is string => typeof value === 'string');
	const fontIds = [...new Set(submittedIds)];
	if (fontIds.length > MAX_FONT_SET_SIZE) {
		return Response.json(
			{
				requestId,
				items: [],
				failedIds: [],
				error: `A font set can contain up to ${MAX_FONT_SET_SIZE} families.`,
			},
			{ status: 413 },
		);
	}
	const invalidIds = fontIds.filter(
		(id) => id.length > MAX_FAMILY_ID_LENGTH || !familyIdPattern.test(id),
	);
	const validIds = fontIds.filter(
		(id) => id.length <= MAX_FAMILY_ID_LENGTH && familyIdPattern.test(id),
	);
	if (validIds.length === 0) {
		return { requestId, items: [], failedIds: invalidIds };
	}

	try {
		const packages = await resolveFontPackages(
			{ ids: validIds, includeRegistry: true },
			apiOptions(request.signal),
		);
		const items = packages.items
			.map(resolveFontSetFamily)
			.filter((item) => item !== undefined);
		// Published packages without registry or license data also count as failures.
		const resolvedIds = new Set(items.map((item) => item.familyId));
		return {
			requestId,
			items,
			failedIds: [
				...invalidIds,
				...validIds.filter((id) => !resolvedIds.has(id)),
			],
		};
	} catch (error) {
		if (request.signal.aborted) {
			throw error;
		}
		// The API Worker owns HTTP failures. Report transport and local failures here.
		if (!isAbortError(error) && getResponseStatus(error) === undefined) {
			logger.error(error, {
				operation: 'font-set.resolve',
				source: 'website-server',
			});
		}
		return {
			requestId,
			items: [],
			failedIds: fontIds,
			error: 'Font details could not be loaded. Try again.',
		};
	}
};
