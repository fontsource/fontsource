import { sourceUrl } from './cdn';
import { fetchArchiveResource } from './download';
import type { RegistrySource } from './registry';

export async function readDesktopFont(
	source: Pick<RegistrySource, 'sha256'>,
	signal?: AbortSignal,
) {
	const digest = source.sha256.replace(/../g, (hex) =>
		String.fromCharCode(Number.parseInt(hex, 16)),
	);
	const response = await fetchArchiveResource(
		'original-font',
		sourceUrl(source.sha256),
		{ integrity: `sha256-${btoa(digest)}`, signal },
	);
	return new Uint8Array(await response.arrayBuffer());
}
