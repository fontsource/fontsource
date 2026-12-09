import { createHash } from 'node:crypto';

import { strFromU8, unzipSync } from 'fflate';
import { expect, it } from 'vitest';

import { createOriginalFontArchive } from './original-fonts';

it('packs the exact source, not the preview, and rejects changed bytes', async () => {
	const bytes = Uint8Array.of(0, 1, 2, 255);
	const source = {
		type: 'static' as const,
		format: 'ttf' as const,
		weight: 400,
		style: 'normal' as const,
		sha256: createHash('sha256').update(bytes).digest('hex'),
		size: bytes.length,
		path: 'ofl/example/Regular.ttf',
		filename: 'Regular.ttf',
		downloadUrl: 'data:application/octet-stream;base64,AAEC/w==',
		previewUrl: 'data:application/octet-stream;base64,AAAA',
		capabilitiesUrl: '/unused',
		fontVersion: null,
		glyphCount: 1,
		codepointCount: 1,
	};
	const family = {
		sources: [source],
		license: {
			id: 'OFL-1.1',
			url: 'https://openfontlicense.org',
			text: 'Example license\n',
		},
	};
	const archive = unzipSync(
		new Uint8Array(
			await (await createOriginalFontArchive(family)).arrayBuffer(),
		),
	);
	expect(archive['fonts/ofl/example/Regular.ttf']).toEqual(bytes);
	expect(strFromU8(archive['LICENSE.txt'])).toBe(family.license.text);
	source.downloadUrl = source.previewUrl;
	await expect(createOriginalFontArchive(family)).rejects.toThrow();
});
