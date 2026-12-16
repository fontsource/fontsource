import { getRegistryFamily } from '@fontsource-utils/api';
import { data } from 'react-router';

import { apiOptions } from '@/utils/api.server';
import { cacheHeaders } from '@/utils/cache';
import { loadRequiredRegistryData } from '@/utils/registry-request.server';
import { type CatalogFont, MAX_PROJECT_BYTES } from './model';

const problem = (message: string, status: number) =>
	data({ problem: message }, { status, headers: cacheHeaders.noStore });

// Resolve only public registry IDs. The specimen, selected glyphs and local files
// never form part of the request or the response.
export async function loadCatalogFont(
	{ pathname, searchParams: params }: URL,
	signal?: AbortSignal,
) {
	if (pathname.replace(/\/$/, '') !== '/tools/optimizer') {
		return null;
	}
	const id = params.get('font');
	const sha = params.get('source');
	if (id === null && sha === null) {
		return null;
	}
	if (
		!id ||
		id.length > 96 ||
		!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) ||
		(sha !== null && !/^[a-f0-9]{64}$/.test(sha)) ||
		params.getAll('font').length !== 1 ||
		params.getAll('source').length > 1
	) {
		return problem(
			'This font link is invalid. Choose a font from the catalog or open a file.',
			400,
		);
	}
	const registry = await loadRequiredRegistryData(
		getRegistryFamily({ id }, apiOptions(signal)),
		signal,
		'Font family',
	).catch((error: unknown) => {
		if (signal?.aborted || !(error instanceof Response)) {
			throw error;
		}
		return error;
	});
	if (registry instanceof Response) {
		return registry.status === 404
			? problem(
					'This family is no longer available. Choose a different font.',
					404,
				)
			: problem(
					'The font catalog is temporarily unavailable. Try again or open a file.',
					503,
				);
	}
	const source = registry.sources.find(
		(item) => item.sha256 === (sha ?? registry.previewSource),
	);
	if (!source || registry.symbols) {
		return problem(
			'This font source is unavailable. Choose another style from the catalog.',
			404,
		);
	}
	if (source.size > MAX_PROJECT_BYTES) {
		return problem('This font exceeds the 250 MB limit.', 413);
	}
	const { sha256, filename, downloadUrl, declaredVariant } = source;
	return {
		id: registry.id,
		family: registry.family,
		license: registry.license.text,
		source: { sha256, filename, downloadUrl, declaredVariant },
	} satisfies CatalogFont;
}
