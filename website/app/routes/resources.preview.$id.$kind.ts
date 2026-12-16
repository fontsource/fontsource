import { listPublishedPackages } from '@fontsource-utils/api';
import type { LoaderFunctionArgs } from 'react-router';

import { apiOptions } from '@/utils/api.server';
import { getJsDelivrPackageUrl } from '@/utils/cdn';
import { loadPreparedPreview } from '@/utils/prepared-preview.server';

// Redirect rather than proxying CSS: relative font URLs must resolve beside the pinned stylesheet.
export const loader = async ({ request, params }: LoaderFunctionArgs) => {
	const { id, kind } = params;
	if (
		!id ||
		!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) ||
		(kind !== 'static' && kind !== 'variable')
	) {
		throw new Response('Unknown preview', { status: 404 });
	}
	const options = apiOptions(request.signal);
	const { prepared, degraded } = await loadPreparedPreview(
		id,
		kind,
		request.signal,
	);
	let location: string;
	if (prepared) {
		location = prepared.href;
	} else {
		// Existing installations remain usable while prepared coverage is being backfilled.
		const version = (await listPublishedPackages(options))[id]?.[kind];
		if (!version) {
			throw new Response('Font preview not available', {
				status: degraded ? 503 : 404,
			});
		}
		location = getJsDelivrPackageUrl(
			`@fontsource${kind === 'variable' ? '-variable' : ''}/${id}`,
			version,
			'index.css',
		);
	}
	return new Response(null, {
		status: 302,
		headers: {
			Location: location,
			'Cache-Control': degraded ? 'no-store' : 'public, max-age=60',
		},
	});
};
