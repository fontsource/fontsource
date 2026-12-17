import { getPreparedArtifact } from '@fontsource-utils/api';

import { apiOptions } from '@/utils/api.server';
import { loadOptionalRegistryData } from './registry-request.server';

export const loadPreparedPreview = async (
	id: string,
	kind: 'static' | 'variable',
	signal: AbortSignal,
) => {
	try {
		const output = await loadOptionalRegistryData(
			getPreparedArtifact({ id, kind }, apiOptions(signal)),
			signal,
			'Font preview',
		);
		if (!output) {
			return { degraded: false };
		}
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
		console.warn(`Prepared preview unavailable for ${id}/${kind}`);
		return { degraded: true };
	}
};
