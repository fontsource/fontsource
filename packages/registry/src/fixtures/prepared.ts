import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { preparedArtifactPrefix } from '@fontsource-utils/formats/prepared-artifacts';
import { vi } from 'vitest';

import { buildArtifacts } from '../build-artifacts.ts';
import { sha256 } from '../shared.ts';

// Build one family from its original font. Only HTTP is simulated.
export async function mockPreparedRegistry(
	root: string,
	source: Uint8Array,
	snapshot: {
		revision: string;
		families: { id: string }[];
		subsets: Record<string, unknown>;
	},
) {
	const { revision, families, subsets } = snapshot;
	const [family] = families;
	const { id } = family;
	const inputs = join(root, 'inputs');
	await mkdir(join(inputs, id, 'sources'), { recursive: true });
	await writeFile(join(inputs, id, 'sources', sha256(source)), source);
	// Like loadBuildSnapshot, preserve declaration order for the artifact identity.
	await writeFile(join(inputs, id, 'snapshot.json'), JSON.stringify(snapshot));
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

	vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
		const { hostname, pathname, search } = new URL(new Request(input).url);
		if (hostname === 'registry.npmjs.org') {
			return new Response(null, { status: 404 });
		}
		if (hostname !== 'api.fontsource.org') {
			throw new Error(`Unexpected request ${input}`);
		}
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
			throw new Error(`Unexpected request ${input}`);
		}
		return new Response(await readFile(file));
	});
	return prepared;
}
