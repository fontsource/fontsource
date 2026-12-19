import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { build } from 'esbuild';

import type { planFamily } from '../build/family.ts';
import type { BuildInputs } from '../build/inputs.ts';
import { sha256 } from '../content.ts';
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

export async function processorIdentities() {
	// Resolve only the processor's runtime dependency tree. Store paths vary
	// between runners, and website or tooling upgrades must not rebuild fonts.
	const [core] = JSON.parse(
		execFileSync(
			'pnpm',
			['list', '--prod', '--depth', 'Infinity', '--lockfile-only', '--json'],
			{
				cwd: join(repositoryRoot, 'packages/core'),
				encoding: 'utf8',
			},
		),
	);

	const dependencies = JSON.stringify(core.dependencies, (key, value) =>
		key === 'path' ? undefined : value,
	);
	const [binary, output, ...serializers] = await Promise.all([
		fingerprint(
			"export {createFontContext} from '@fontsource-utils/core'; export {compileFamily} from './build/family.ts'",
		),
		fingerprint(
			"export {planFamily} from './build/family.ts'; export {renderCSSAssets} from '@fontsource-utils/core/css'",
		),
		// Keep schema serializers, but don't bundle every catalog validator
		// reachable from the prepared manifest (e.g. taxonomy validation).
		...[
			'build/prepared-output.ts',
			'build/v5-imports.ts',
			'formats/prepared-artifacts.ts',
			'formats/package-output.ts',
			'formats/package-metadata.ts',
			'content.ts',
		].map(async (path) =>
			sha256(await readFile(join(import.meta.dirname, '..', path))),
		),
	]);
	const compiler = sha256(
		JSON.stringify([process.versions.node, dependencies, binary]),
	);
	return {
		compiler,
		processor: sha256(JSON.stringify([compiler, output, ...serializers])),
	};
}

export const processorIdentity = async () =>
	(await processorIdentities()).processor;

// Include the ordered selections and targets, not catalog metadata or the
// display family (the explicit id, not that label, determines filenames).
export function compilationIdentity(
	compiler: string,
	{ family: _, ...plan }: ReturnType<typeof planFamily>,
) {
	return sha256(JSON.stringify({ compiler, plan }));
}

export const artifactIdentity = (
	processor: string,
	{ families: [family], subsets }: Pick<BuildInputs, 'families' | 'subsets'>,
) => sha256(JSON.stringify({ processor, family, subsets }));
