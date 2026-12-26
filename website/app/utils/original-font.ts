import { fetchArchiveResource } from './download';
import type { RegistrySource } from './registry';

export async function readDesktopFont(
	source: Pick<RegistrySource, 'sha256' | 'filename' | 'downloadUrl'>,
	signal?: AbortSignal,
) {
	const digest = source.sha256.replace(/../g, (hex) =>
		String.fromCharCode(Number.parseInt(hex, 16)),
	);
	const response = await fetchArchiveResource(
		'original-font',
		new URL(source.downloadUrl, 'https://api.fontsource.org'),
		{ integrity: `sha256-${btoa(digest)}`, signal },
	);
	return new Uint8Array(await response.arrayBuffer());
}
