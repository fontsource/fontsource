import type { ListPublishedPackagesResponse } from '@fontsource-utils/api';

const triggerBlobDownload = (filename: string, blob: Blob) => {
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

export { triggerBlobDownload };
