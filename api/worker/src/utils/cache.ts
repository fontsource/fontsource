/**
 * Converts a date-like value into a valid HTTP date string.
 */
export const toHttpDate = (
	value: Date | string | undefined,
): string | undefined => {
	if (!value) {
		return undefined;
	}

	const date = value instanceof Date ? value : new Date(value);

	if (Number.isNaN(date.getTime())) {
		return undefined;
	}

	return date.toUTCString();
};

export const respondWithObject = (
	object: R2Object | R2ObjectBody,
	contentType: string,
	cachePolicy: HeadersInit,
	filename?: string,
): Response => {
	const headers = new Headers(cachePolicy);
	headers.set('Content-Type', contentType);
	headers.set('ETag', object.httpEtag);
	headers.set('Last-Modified', object.uploaded.toUTCString());

	// R2 returns metadata without a body when a conditional read finds no change.
	if (!('body' in object)) {
		return new Response(null, { status: 304, headers });
	}

	if (filename) {
		headers.set('Content-Disposition', `attachment; filename="${filename}"`);
	}
	return new Response(object.body, { headers });
};
