import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { preparedArtifactPrefix } from '@fontsource-utils/formats/prepared-artifacts';
import { http, server } from '@fontsource-utils/testing/http';
import { vi } from 'vitest';

import * as identity from '../artifacts/identity.ts';
import { buildArtifacts } from '../build-artifacts.ts';
import { sha256 } from '../shared.ts';
import { abelFixture } from './abel.ts';

// Fingerprint the installed toolchain once for a suite that builds many times.
export async function pinProcessorIdentities() {
	const tooling = await identity.processorIdentities();
	const spy = vi
		.spyOn(identity, 'processorIdentities')
		.mockResolvedValue(tooling);
	return () => spy.mockRestore();
}

export function serveAbel(revision: string, name = 'Abel') {
	const api = 'https://api.fontsource.org/v1/registry';
	const { source, snapshot, sha256 } = abelFixture();
	const headers = { 'X-Registry-Revision': revision };
	const download = vi.fn(() => new Response(new Uint8Array(source)));
	server.use(
		http.get(`${api}/subsets/latin`, () =>
			Response.json(snapshot.subsets.latin, { headers }),
		),
		http.get(`${api}/families/:id`, ({ params }) =>
			Response.json(
				{ ...snapshot.families[0], id: params.id, family: name },
				{ headers },
			),
		),
		http.get(`${api}/sources/${sha256}`, download),
	);
	return download;
}

interface FamilyFixture {
	source: Uint8Array;
	snapshot: {
		revision: string;
		families: { id: string }[];
		subsets: Record<string, unknown>;
	};
}

export async function writeBuildInputs(
	root: string,
	{ source, snapshot }: FamilyFixture,
) {
	const inputs = join(root, 'inputs');
	const directory = join(inputs, snapshot.families[0].id);
	const sourcePath = join(directory, 'sources', sha256(source));
	const snapshotPath = join(directory, 'snapshot.json');
	await mkdir(join(directory, 'sources'), { recursive: true });
	await writeFile(sourcePath, source);
	// Like loadBuildSnapshot, preserve declaration order for the artifact identity.
	await writeFile(snapshotPath, JSON.stringify(snapshot));
	return { inputs, sourcePath, snapshotPath };
}

// Build one family from its original font. Only HTTP is simulated.
export async function mockPreparedRegistry(
	root: string,
	fixture: FamilyFixture,
) {
	const {
		revision,
		families: [family],
		subsets,
	} = fixture.snapshot;
	const { id } = family;
	const { inputs } = await writeBuildInputs(root, fixture);
	const prepared = await buildArtifacts([id], { inputs, out: root });

	const base = `/v1/registry/families/${id}`;
	const artifact = prepared[0].artifact;
	const views = new Map<string, unknown>([
		['/v1/registry/revision', { revision }],
		[`/v1/registry/families?revision=${revision}`, [{ id }]],
		[`${base}?revision=${revision}`, family],
	]);
	for (const [key, subset] of Object.entries(subsets)) {
		views.set(`/v1/registry/subsets/${key}?revision=${revision}`, subset);
	}
	const files = new Map<string, string>();
	for (const output of prepared) {
		const directory = join(
			root,
			preparedArtifactPrefix(id, output.kind, output.artifact),
		);
		const url = `${base}/artifacts/${output.kind}`;
		views.set(`${url}?artifact=${output.artifact}`, output);
		if (output.kind === 'static') {
			views.set(url, output);
		}
		for (const file of output.files) {
			files.set(file.url, join(directory, file.path));
		}
	}

	server.use(
		http.get(
			'https://api.fontsource.org/v1/registry/*',
			async ({ request }) => {
				const { pathname, search } = new URL(request.url);
				const key = pathname + search;
				if (views.has(key)) {
					return Response.json(views.get(key), {
						headers: { 'X-Registry-Revision': revision },
					});
				}
				if (key === `${base}/artifacts/variable?artifact=${artifact}`) {
					return new Response(null, { status: 404 });
				}
				const file = files.get(key);
				if (!file) {
					throw new Error(`Unexpected request for prepared registry: ${key}`);
				}
				return new Response(await readFile(file));
			},
		),
	);
	return prepared;
}
