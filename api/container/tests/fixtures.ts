import { loadFontFixture } from '@fontsource-utils/font-fixtures';
import { http, server } from '@fontsource-utils/testing/http';
import { gzipSync } from 'fflate';
import { packTar } from 'modern-tar';
import { beforeEach } from 'vitest';

import { publishedFiles } from '../../tests/fixtures/published-files.ts';

export function captureContainerUploads() {
	const bucket = 'https://r2.test/fonts/';
	const uploads = new Map<string, Request>();

	function uploaded(key: string) {
		const request = uploads.get(key);
		if (!request) {
			throw new Error(`Missing upload: ${key}`);
		}
		return request;
	}

	beforeEach(() => {
		uploads.clear();
		server.use(
			http.head(`${bucket}*`, () => new Response(null, { status: 404 })),
			http.put(`${bucket}*`, ({ request }) => {
				const key = decodeURIComponent(request.url.slice(bucket.length));
				uploads.set(key, request);
				return new Response(null);
			}),
		);
	});

	return { bucket, uploads, uploaded };
}

export const staticWoff2Bytes = loadFontFixture('abel-latin-400-normal.woff2');
export const staticWoffBytes = loadFontFixture('abel-latin-400-normal.woff');
export const variableWoff2Bytes = loadFontFixture(
	'recursive-latin-full-normal.woff2',
);

export const createPackageTarball = async (
	id: string,
	isVariable = false,
	filenames = publishedFiles[
		`@fontsource${isVariable ? '-variable' : ''}/${id}`
	],
	staticWoff2: Uint8Array = staticWoff2Bytes,
): Promise<Uint8Array> => {
	if (!filenames) {
		throw new Error(`Missing published files for ${id}`);
	}
	const files: [string, Uint8Array][] = [];

	for (const filename of filenames) {
		const bytes = isVariable
			? variableWoff2Bytes
			: filename.endsWith('.woff2')
				? staticWoff2
				: staticWoffBytes;
		files.push([`package/files/${id}-${filename}`, bytes]);
	}

	files.push(['package/LICENSE', new TextEncoder().encode('Example License')]);

	return gzipSync(
		await packTar(
			files.map(([name, body]) => ({
				header: { name, size: body.byteLength, type: 'file' },
				body,
			})),
		),
	);
};
