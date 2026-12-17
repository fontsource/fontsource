import {
	downloadPackages,
	registryUrl,
} from '@fontsource-utils/packager/download';
import { loadArtifactCatalog } from '@fontsource-utils/registry/catalog';
import { IdSchema } from '@fontsource-utils/registry/views';
import { z } from 'zod';

export interface BuildOptions {
	all?: boolean;
	out: string;
	from?: string;
	offline?: boolean;
}

export async function build(
	requested: string[],
	{ all, out, from, offline }: BuildOptions,
) {
	const inputs = [requested.length, all, from !== undefined].filter(Boolean);
	if (inputs.length !== 1) {
		throw new Error(
			'Specify family IDs or --all, a source directory, or --from <package-tree>',
		);
	}
	if (from !== undefined) {
		if (!from) {
			throw new Error('Specify a package tree with --from');
		}
		const { rebuildPackages } = await import(
			'@fontsource-utils/packager/replay'
		);
		return { ...(await rebuildPackages(from, out, offline)), directory: out };
	}
	if (offline) {
		throw new Error('--offline requires --from');
	}
	const [first] = requested;
	// Bare names are always registry IDs, even when a matching directory exists.
	if (requested.length === 1 && /(^\.|[\\/])/.test(first)) {
		const { buildSubmission } = await import(
			'@fontsource-utils/packager/submission'
		);
		await buildSubmission(first, out);
		return { families: 1, directory: out };
	}
	const ids = all
		? (await loadArtifactCatalog(registryUrl)).eligible
		: z.array(IdSchema).parse([...new Set(requested)]);
	if (!ids.length) {
		throw new Error('Empty selection');
	}
	await downloadPackages(ids, out);
	return { families: ids.length, directory: out };
}
