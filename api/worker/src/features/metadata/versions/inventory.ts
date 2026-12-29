import { fetchPackageVersions } from '../../../../../shared/upstream.ts';
import { KV_CACHE_TTLS } from '../../../constants.ts';
import type { VersionResponse } from '../../../schemas/metadata.ts';
import { sortPublishedVersionsDesc } from '../../font-tag.ts';

export async function getVersions(id: string): Promise<VersionResponse> {
	const [versions, variable] = await Promise.all([
		getPublishedVersions(id, false).then(sortPublishedVersionsDesc),
		getPublishedVersions(id, true).then(sortPublishedVersionsDesc),
	]);
	return {
		latest: versions[0] ?? '',
		static: versions,
		...(variable.length > 0 && { latestVariable: variable[0], variable }),
	};
}

export const getPublishedVersions = (
	id: string,
	isVariable: boolean,
): Promise<string[]> =>
	fetchPackageVersions(id, KV_CACHE_TTLS.versions, isVariable);
