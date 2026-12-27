import { isDeepStrictEqual } from 'node:util';

import { sha256 } from '@fontsource-utils/formats/content';
import * as sanitizer from '@fontsource-utils/sanitizer';

import baseline from './font-check.json' with { type: 'json' };

function allowKnownErrors(bytes: Uint8Array, errors: string[]) {
	const digest = sha256(bytes);
	return baseline.some(
		(entry) =>
			entry.sha256.includes(digest) && isDeepStrictEqual(entry.errors, errors),
	);
}

export function checkFont(bytes: Uint8Array, label: string) {
	return sanitizer.checkFont(bytes, label, allowKnownErrors);
}

export function checkDirectory(directory: string) {
	return sanitizer.checkDirectory(directory, allowKnownErrors);
}
