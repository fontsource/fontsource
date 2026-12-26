import { getPreparedArtifact } from '@fontsource-utils/api';
import { logger } from '@fontsource-utils/telemetry/logger';

import { apiOptions } from '@/utils/api.server';
import { getResponseStatus, isAbortError } from './registry-request.server';

export const loadPreparedPreview = async (
	id: string,
	kind: 'static' | 'variable',
	signal: AbortSignal,
) => {
	try {
		const output = await getPreparedArtifact({ id, kind }, apiOptions(signal));
		const css = output.files.find((file) => file.path === 'index.css');
		if (!css) {
			throw new Error('Missing index.css');
		}
		return {
			prepared: {
				output,
				href: new URL(css.url, 'https://api.fontsource.org').href,
			},
			degraded: false,
		};
	} catch (error) {
		if (signal.aborted) {
			throw error;
		}
		const status = getResponseStatus(error);
		if (status === undefined && !isAbortError(error)) {
			logger.warn('Prepared preview unavailable', {
				operation: 'preview.prepare',
				kind,
			});
		}
		return { degraded: status !== 404 };
	}
};
