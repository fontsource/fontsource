import { packageStylesheet } from '@/utils/cdn';
import type { ResolvedFontSetFamily } from './model';

const getCdnStylesheetUrl = (item: ResolvedFontSetFamily) =>
	packageStylesheet(item.packageName, item.packageVersion);

const getFontSetUsageCSS = (items: ResolvedFontSetFamily[]) =>
	items
		.map(
			(item) =>
				`.font-${item.familyId} {\n  font-family: ${JSON.stringify(item.fontFamily)};\n}`,
		)
		.join('\n\n');

export { getCdnStylesheetUrl, getFontSetUsageCSS };
