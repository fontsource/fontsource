import { expect, it } from 'vitest';

import {
	fetchPackageAssetBytes,
	fetchPackageFileList,
	fetchPackageTarball,
	UpstreamNotFoundError,
} from '../shared/upstream.ts';
import { mockUpstreamResponses } from './network.ts';

it('reports a missing jsDelivr package asset', async () => {
	mockUpstreamResponses({
		'https://cdn.jsdelivr.net/npm/@fontsource/abel@5.2.7/files/abel-latin-400-normal.woff2':
			new Response(null, { status: 404 }),
	});

	await expect(
		fetchPackageAssetBytes('abel', '5.2.7', 'latin-400-normal.woff2'),
	).rejects.toBeInstanceOf(UpstreamNotFoundError);
});

it('lists only the published family files from the jsDelivr flat endpoint', async () => {
	mockUpstreamResponses({
		'https://data.jsdelivr.com/v1/packages/npm/@fontsource/noto-sans-jp@5.2.7?structure=flat':
			Response.json({
				files: [
					{ name: '/files/noto-sans-jp-japanese-400-normal.woff2' },
					{ name: '/files/noto-sans-jp-latin-400-normal.woff2' },
					{ name: '/README.md' },
				],
			}),
	});

	await expect(fetchPackageFileList('noto-sans-jp', '5.2.7')).resolves.toEqual(
		new Set(['japanese-400-normal.woff2', 'latin-400-normal.woff2']),
	);
});

it('loads the exact variable package tarball from npm', async () => {
	const tarball = new Uint8Array([1, 2, 3]);
	mockUpstreamResponses({
		'https://registry.npmjs.org/@fontsource-variable/recursive/-/recursive-5.2.8.tgz':
			new Response(tarball),
	});

	const stream = await fetchPackageTarball('recursive', '5.2.8', true);
	await expect(new Response(stream).bytes()).resolves.toEqual(tarball);
});
