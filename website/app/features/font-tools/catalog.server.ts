import type { ListRegistryFamilySourcesResponse } from '@fontsource-utils/api';
import { IdSchema, Sha256Schema } from '@fontsource-utils/formats/views';
import { data } from 'react-router';

import { cacheHeaders } from '@/utils/cache';
import { loadFamilySources } from '@/utils/family-sources.server';
import { type CatalogFont, MAX_PROJECT_BYTES } from './model';

const CatalogIdSchema = IdSchema.max(96);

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
	const ids = params.getAll('font');
	const sources = params.getAll('source');
	if (!ids.length && !sources.length) {
		return null;
	}
	const [id] = ids;
	const [sha] = sources;
	if (
		ids.length !== 1 ||
		sources.length > 1 ||
		!CatalogIdSchema.safeParse(id).success ||
		(sha !== undefined && !Sha256Schema.safeParse(sha).success)
	) {
		return problem(
			'This font link is invalid. Choose a font from the catalog or open a file.',
			400,
		);
	}
	let registry: ListRegistryFamilySourcesResponse;
	try {
		registry = await loadFamilySources(id, signal);
	} catch (error) {
		if (signal?.aborted || !(error instanceof Response)) {
			throw error;
		}
		return error.status === 404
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
		return problem('This font file is unavailable. Choose another style.', 404);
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
