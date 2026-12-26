import type { ListPublishedPackagesResponse } from '@fontsource-utils/api';

export const triggerBlobDownload = (filename: string, blob: Blob) => {
	const objectUrl = URL.createObjectURL(blob);
	const anchor = document.createElement('a');

	try {
		anchor.href = objectUrl;
		anchor.download = filename;
		document.body.appendChild(anchor);
		anchor.click();
	} finally {
		anchor.remove();
		window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
	}
};

export const publishedDownloadQuery = (
	versions?: ListPublishedPackagesResponse[string],
) => {
	const query = new URLSearchParams();
	if (versions?.static) {
		query.set('static', versions.static);
	}
	if (versions?.variable) {
		query.set('variable', versions.variable);
	}
	return query.size ? query.toString() : undefined;
};

type ArchiveResource = 'original-font' | 'web-package' | 'archive-unavailable';

export async function fetchArchiveResource(
	resource: ArchiveResource,
	url: string | URL,
	init: RequestInit,
) {
	const response = await fetch(url, init).catch((error: unknown) => {
		if (init.signal?.aborted) {
			throw error;
		}
		throw new ArchiveError('Download request failed', resource);
	});
	if (!response.ok) {
		throw new ArchiveError('Download unavailable', resource);
	}
	return response;
}

type ArchiveFailure =
	| ArchiveResource
	| 'invalid-package'
	| 'too-large'
	| 'invalid-family'
	| 'build-timeout';

export class ArchiveError extends Error {
	readonly code: ArchiveFailure;

	constructor(message: string, code: ArchiveFailure) {
		super(message);
		this.code = code;
	}

	get expected() {
		return this.code === 'too-large' || this.code === 'invalid-family';
	}
}
