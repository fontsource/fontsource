import type { LoaderFunctionArgs } from 'react-router';

import { getPreparedArtifact, listPublishedPackages } from '@/generated/api';
import { getJsDelivrPackageUrl } from '@/utils/cdn';
import { loadOptionalRegistryData } from '@/utils/registry-request.server';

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
	const options = { signal: request.signal };
	let degraded = false;
	const prepared = await loadOptionalRegistryData(
		getPreparedArtifact({ id, kind }, options),
		request.signal,
		'Font preview',
	).catch((error: unknown) => {
		if (request.signal.aborted) {
			throw error;
		}
		// Preview delivery is optional; a prepared-service outage must not hide a verified install.
		console.warn(`Prepared preview unavailable for ${id}/${kind}`);
		degraded = true;
		return undefined;
	});
	let location: string;
	if (prepared) {
		const css = prepared.files.find((file) => file.path === 'index.css');
		if (!css) {
			throw new Response('Incomplete prepared font', { status: 502 });
		}
		location = new URL(css.url, 'https://api.fontsource.org').href;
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
