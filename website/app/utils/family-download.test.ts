import { createHash } from 'node:crypto';

import { serveTarball } from '@fontsource-utils/testing/npm';
import { gzipSync, strFromU8, unzipSync } from 'fflate';
import { packTar } from 'modern-tar';
import { expect, it } from 'vitest';

import { serveApi } from '../../test/api';
import { createFamilyArchive } from './family-download';

it('keeps desktop originals and self-hostable web packages in one ZIP', async () => {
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
		previewUrl: 'data:application/octet-stream;base64,AAAA',
		fontVersion: null,
	};
	const path = `/v1/sources/${source.sha256}`;
	serveApi(path, new Response(bytes));
	const family = {
		id: 'example',
		sources: [source],
		license: {
			id: 'OFL-1.1',
			url: 'https://openfontlicense.org',
			text: 'Example license\n',
		},
	};
	const css = '@font-face{src:url(./files/example.woff2)}';
	const tar = await packTar([
		{ header: { name: 'package/index.css', size: css.length }, body: css },
		{
			header: { name: 'package/files/example.woff2', size: bytes.length },
			body: bytes,
		},
	]);
	serveTarball('@fontsource/example/-/example-5.3.1.tgz', gzipSync(tar));
	const zip = await createFamilyArchive(family, { static: '5.3.1' });
	const archive = unzipSync(new Uint8Array(await zip.arrayBuffer()));
	expect(archive['desktop/Regular.ttf']).toEqual(bytes);
	expect(archive['web/static/files/example.woff2']).toEqual(bytes);
	expect(strFromU8(archive['web/static/index.css'])).toBe(css);
	expect(strFromU8(archive['desktop/LICENSE.txt'])).toBe(family.license.text);
	serveApi(path, new Response(Uint8Array.of(0, 0, 0)));
	await expect(createFamilyArchive(family, {})).rejects.toMatchObject({
		code: 'original-font',
	});
});
