import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { FamilyPlan } from '@fontsource-utils/distribution';
import { sha256 } from '@fontsource-utils/formats/content';
import { build } from 'esbuild';
import { z } from 'zod';

import type { BuildInputs } from '../build/inputs.ts';
import { repositoryRoot } from '../data.ts';

// Fingerprint the reachable implementation, not unrelated inspection exports
// or the chunk filenames emitted by the core build. Never execute this bundle.
async function fingerprint(contents: string) {
	const result = await build({
		stdin: {
			contents,
			resolveDir: join(repositoryRoot, 'packages/registry/src'),
		},
		bundle: true,
		write: false,
		platform: 'node',
		format: 'esm',
		target: 'esnext',
		external: ['@glypht/*'],
		minifyWhitespace: true,
		legalComments: 'none',
	});
	return sha256(result.outputFiles[0].contents);
}

const coreListing = z.tuple([
	z.object({
		name: z.literal('@fontsource-utils/core'),
		dependencies: z
			.record(
				z.string(),
				z
					.record(z.string(), z.unknown())
					.refine(
						(dep) => typeof dep.version === 'string' && dep.version.length > 0,
					),
			)
			.refine((deps) => Object.keys(deps).length > 0),
	}),
]);

export async function processorIdentities() {
	// Resolve only the processor's runtime dependency tree. Store paths vary
	// between runners, and website or tooling upgrades must not rebuild fonts.
	const listing = execFileSync(
		'pnpm',
		['list', '--prod', '--depth', 'Infinity', '--lockfile-only', '--json'],
		{
			cwd: join(repositoryRoot, 'packages/core'),
			encoding: 'utf8',
		},
	);
	const [core] = coreListing.parse(JSON.parse(listing));

	const dependencies = JSON.stringify(core.dependencies, (key, value) =>
		key === 'path' ? undefined : value,
	);
	const [binary, output, ...serializers] = await Promise.all([
		fingerprint(
			"export {createFontContext} from '@fontsource-utils/core'; export {compileFamily} from '@fontsource-utils/distribution'",
		),
		fingerprint(
			"export {planFamily, planOutput} from '@fontsource-utils/distribution'; export {renderCSSAssets} from '@fontsource-utils/core/css'",
		),
		// Keep schema serializers, but don't bundle every catalog validator
		// reachable from the prepared manifest (e.g. taxonomy validation).
		...[
			import.meta.resolve('../build/prepared-output.ts'),
			import.meta.resolve('@fontsource-utils/formats/prepared-artifacts'),
			import.meta.resolve('@fontsource-utils/formats/package-output'),
			import.meta.resolve('@fontsource-utils/formats/package-metadata'),
			import.meta.resolve('@fontsource-utils/formats/content'),
		].map(async (path) => sha256(await readFile(new URL(path)))),
	]);
	const compiler = sha256(
		JSON.stringify([process.versions.node, dependencies, binary]),
	);
	const processor = sha256(JSON.stringify([compiler, output, ...serializers]));
	return { compiler, processor };
}

// Only binary inputs belong here. Output policy is replayed even on a hit.
export function compilationIdentity(
	compiler: string,
	plan: FamilyPlan['compilation'],
) {
	return sha256(JSON.stringify({ compiler, plan }));
}

export function artifactIdentity(
	processor: string,
	{ family, subsets }: BuildInputs,
) {
	return sha256(JSON.stringify({ processor, family, subsets }));
}
