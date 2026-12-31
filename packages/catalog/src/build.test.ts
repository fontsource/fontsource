import { FontCatalogSchema } from '@fontsource-utils/formats/catalog';
import { describePackage } from '@fontsource-utils/formats/package-metadata';
import { packageView } from '@fontsource-utils/registry/prepared-output';
import {
	mockPreparedRegistry,
	recursiveFixture,
	serveLocalArtifacts,
	setupRegistryR2,
} from '@fontsource-utils/registry/testing';
import { temporaryDirectory } from '@fontsource-utils/testing/files';
import { http, server } from '@fontsource-utils/testing/http';
import { expect, it } from 'vitest';

import { buildRecord } from './build.ts';

setupRegistryR2();
it('projects the pinned package rather than a newer discovery name or license', async () => {
	const root = await temporaryDirectory('published');
	const prepared = await mockPreparedRegistry(root, recursiveFixture());
	const output = prepared.find((pkg) => pkg.kind === 'static');
	const sibling = prepared.find((pkg) => pkg.kind === 'variable');
	expect.assert(output && sibling);
	const variable = { ...sibling.manifest, family: 'Recursive VF' };
	const { id, kind, manifest, artifact } = output;
	const metadata = describePackage(output.metadata, manifest);
	const version = '6.0.0';
	const versions = { static: version, variable: '6.0.1' };
	const url = `https://api.fontsource.org/v1/packages/${id}/${kind}/${version}`;
	const pin = packageView(metadata, manifest, artifact).hash;
	serveLocalArtifacts(root);
	server.use(
		http.get(
			`https://api.fontsource.org/v1/packages/${id}/variable/${versions.variable}`,
			() =>
				Response.json({
					id,
					kind: 'variable',
					version: versions.variable,
					manifest: variable,
					metadata: describePackage(
						{ ...sibling.metadata, family: variable.family },
						variable,
					),
				}),
		),
		http.get(
			`https://registry.npmjs.org/@fontsource/recursive/${version}`,
			() =>
				Response.json({
					name: '@fontsource/recursive',
					version,
					fontsource: pin,
				}),
		),
		http.get(url, () =>
			Response.json({ id, kind, version, manifest, metadata }),
		),
	);
	const project = (mode: 'stage' | 'preview' = 'stage') =>
		buildRecord(
			id,
			versions,
			{
				axes: {},
				languages: {},
				taxonomy: { classifications: {}, tags: {} },
				families: new Map([
					[
						id,
						{
							family: 'Roboto',
							designer: 'Designer',
							languages: [],
							tags: [],
							classifications: [],
						},
					],
				]),
			},
			0,
			0,
			mode,
		);
	const row = await project();
	expect(row.record.family).toBe('Roboto');
	const catalog = FontCatalogSchema.parse({ [id]: row.font });
	expect(catalog[id]).toMatchObject({
		subsets: ['latin'],
		defSubset: 'latin',
		id,
		family: 'Recursive',
		license: { type: output.metadata.license.id },
		npmVersion: version,
		packages: versions,
		variableFamily: 'Recursive VF',
		variable: { wght: { min: '300', max: '1000', default: '300', step: '1' } },
		unicodeRange: { latin: 'U+0030-0039' },
	});

	// A delay beyond the retry budget forces the staged read to use the npm pin.
	server.use(
		http.get(
			url,
			() =>
				new Response(null, {
					status: 502,
					headers: {
						'Retry-After': '120',
						'X-Fontsource-Package-Error': 'unavailable',
					},
				}),
		),
	);
	await expect(project('preview')).rejects.toMatchObject({ status: 502 });
	// Legacy responses cannot distinguish an outage from corrupt package data.
	server.use(
		http.get(
			url,
			() =>
				new Response(null, { status: 502, headers: { 'Retry-After': '120' } }),
			{ once: true },
		),
	);
	await expect(project()).rejects.toMatchObject({ status: 502 });
	server.use(
		http.get(
			url,
			() =>
				new Response(null, {
					status: 502,
					headers: { 'X-Fontsource-Package-Error': 'invalid' },
				}),
			{ once: true },
		),
	);
	await expect(project()).rejects.toMatchObject({ status: 502 });
	const recovered = await project();
	expect(recovered.record).toEqual(row.record);
	expect(recovered.font).toEqual(catalog[id]);

	server.use(
		http.get(url, () =>
			Response.json({
				id,
				kind,
				version: '6.0.1',
				manifest,
				metadata,
			}),
		),
	);
	await expect(project()).rejects.toThrow('Unverified package output');
});
