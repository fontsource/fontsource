import type { GetFamilyResponse } from '@fontsource-utils/api';

import type { RegistryFamily } from './registry';

export function withSourceUrls(family: GetFamilyResponse): RegistryFamily {
	return {
		...family,
		sources: family.sources.map((source) => ({
			...source,
			downloadUrl: `/v1/sources/${source.sha256}`,
		})),
	};
}
