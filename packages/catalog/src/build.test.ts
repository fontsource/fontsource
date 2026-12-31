import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { FontCatalogSchema } from '@fontsource-utils/formats/catalog';
import { packageView } from '@fontsource-utils/formats/content';
import { describePackage } from '@fontsource-utils/formats/package-metadata';
import { preparedArtifactPrefix } from '@fontsource-utils/formats/prepared-artifacts';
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
import { stageViews } from './snapshots.ts';

const { registry: bucket } = setupRegistryR2();
it('projects the pinned package rather than a newer discovery name or license', async () => {
	const root = await temporaryDirectory('published');
	const fixture = recursiveFixture();
	fixture.snapshot.subsets.latin.unicodeRange = 'U+0020-007E';
	const prepared = await mockPreparedRegistry(root, fixture);
	const output = prepared.find((pkg) => pkg.kind === 'static');
	const sibling = prepared.find((pkg) => pkg.kind === 'variable');
	expect.assert(output && sibling);
	const variable = { ...sibling.manifest, family: 'Recursive VF' };
	const { id, kind, manifest, artifact } = output;
	// Pairing metrics need the full Latin probe. R2 has only the shared font.
	const font = output.files.find((file) => file.path.endsWith('.woff2'));
	expect.assert(font);
	await mkdir(join(root, 'blobs/sha256'), { recursive: true });
	await rename(
		join(root, preparedArtifactPrefix(id, kind, artifact), font.path),
		join(root, 'blobs/sha256', font.sha256),
	);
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
	const languages = {
		en_Latn: { language: 'en', script: 'Latn', name: 'English' },
	};
	const metrics = {
		advances: new Array<number>(52).fill(500),
		x: 450,
		cap: 700,
	};
	const project = (mode: 'stage' | 'preview' = 'stage', staticOnly = false) =>
		buildRecord(
			id,
			staticOnly ? { static: version } : versions,
			{
				axes: {},
				languages,
				taxonomy: {
					classifications: { display: { label: 'Display' } },
					tags: {},
				},
				families: new Map([
					[
						id,
						{
							family: 'Roboto',
							status: 'active',
							designer: 'Designer',
							languages: ['en_Latn'],
							tags: [],
							classifications: ['display'],
						},
					],
				]),
			},
			0,
			0,
			mode,
			staticOnly ? async () => metrics : undefined,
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
		unicodeRange: { latin: 'U+0020-007E' },
	});

	// A display-only catalog has no body candidates, but its family remains addressable.
	const single = await project('stage', true);
	expect.assert(single.pairing);
	expect(single.pairing.sheets['400.css'].metrics).toEqual(metrics);
	const views = new Map<string, string>();
	server.use(
		http.head(
			`${bucket}/views/sha256/:hash`,
			() => new Response(null, { status: 404 }),
		),
		http.put(`${bucket}/views/sha256/:hash`, async ({ request, params }) => {
			views.set(String(params.hash), await request.text());
			return new Response(null);
		}),
	);
	const specimens = join(root, 'specimens.json');
	await writeFile(specimens, '{}');
	await stageViews(
		root,
		{ [id]: { static: version } },
		{ [id]: single.font },
		{},
		{ [id]: single.pairing },
		languages,
		specimens,
	);
	const selection: { catalog: string; pairings: string } = JSON.parse(
		await readFile(join(root, 'selection.json'), 'utf8'),
	);
	expect(views.get(selection.catalog)).toBeDefined();
	const index: { companions: unknown; families: Record<string, string> } =
		JSON.parse(views.get(selection.pairings) ?? 'null');
	expect(index.companions).toEqual({});
	expect(JSON.parse(views.get(index.families[id]) ?? 'null')).toMatchObject({
		family: { name: 'Recursive' },
		body: null,
		choices: [],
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
