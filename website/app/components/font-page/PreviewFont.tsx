import { preload } from 'react-dom';

import {
	getRegistrySourcePreviewCSS,
	getRegistrySourcePreviewFamily,
} from '@/utils/font-preview';
import type { RegistrySource } from '@/utils/registry';

// Let the browser paint the real specimen without waiting for hydration.
// Color fonts with alternative sources leave the choice to CSS.
export function PreviewFont({
	source,
	subset,
	headingFamily,
}: {
	source: RegistrySource;
	subset?: string;
	headingFamily?: string;
}) {
	const family =
		headingFamily ?? getRegistrySourcePreviewFamily(source, subset);
	if (subset || source.previewUrl?.startsWith('/v1/sources/')) {
		preload(subset ?? `https://api.fontsource.org${source.previewUrl}`, {
			as: 'font',
			type: 'font/woff2',
			crossOrigin: 'anonymous',
		});
	}
	return (
		<style>
			{getRegistrySourcePreviewCSS(
				source,
				family,
				subset,
				headingFamily ? 'swap' : 'block',
			)}
		</style>
	);
}
