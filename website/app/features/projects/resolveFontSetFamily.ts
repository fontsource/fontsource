import type { ResolveFontPackagesResponse } from '@fontsource-utils/api';

import { getFontDisplayName } from '@/utils/font-summary';
import type { ResolvedFontSetFamily } from './model';

const resolveFontSetFamily = (
	artifact: ResolveFontPackagesResponse['items'][number],
): ResolvedFontSetFamily | undefined => {
	const { registry } = artifact;
	if (!registry?.license) {
		return;
	}

	return {
		familyId: artifact.id,
		family: getFontDisplayName(registry),
		classification: registry.classifications[0],
		designer: registry.designer,
		packageName: artifact.packageName,
		packageVersion: artifact.packageVersion,
		versions: artifact.versions,
		fontFamily: artifact.fontFamily,
		previewText:
			registry.sampleText?.short.trim() || registry.sampleText?.long?.trim(),
		license: { id: registry.license.id, url: registry.license.url },
	};
};

export { resolveFontSetFamily };
