import { logger } from '@fontsource-utils/telemetry/logger';
import { isRouteErrorResponse } from 'react-router';

import { isAbortError } from './registry-request.server';

export function logRequestError(error: unknown, request: Request) {
	if (
		request.signal.aborted ||
		isAbortError(error) ||
		((isRouteErrorResponse(error) || error instanceof Response) &&
			error.status < 500)
	) {
		return;
	}
	if (!import.meta.env.PROD) {
		console.error(error);
		return;
	}
	logger.error(error, {
		operation: 'website.request',
		source: 'website-server',
		method: request.method,
	});
}
