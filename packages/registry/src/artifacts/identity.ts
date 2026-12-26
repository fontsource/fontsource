import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { sha256 } from '@fontsource-utils/formats/content';
import { build } from 'esbuild';

import type { planFamily } from '../build/family.ts';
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
			import.meta.resolve('../build/prepared-output.ts'),
			import.meta.resolve('../build/v5-imports.ts'),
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

	// The formats move changed serializer imports, and the coverage refactor
	// left all pre-includeExtra plans unchanged. Match only those exact two
	// components to their 97c95a5f84 equivalents. Keep the runtime, compiler
	// and other serializers live. Retire on the next intentional rebuild.
	const [prepared, ...rest] = serializers;
	const compatible =
		output ===
			'4556e135a0d02389b7ba0a2f5e70ca43606f51baee3b703d8a55a95485cf26b1' &&
		prepared ===
			'efecd841d9b3556176356bcbb31ae6a6d44b5ea8bd4201ff336fe01684f7dac7';
	const artifactProcessor = compatible
		? sha256(
				JSON.stringify([
					compiler,
					'8cea34828c15c2e870eea9eacb5a4319a720690f3815b5164910b4b156813782',
					'2d3b3210df32669ca16470c14d97578f70f9e0bc51d981907e07271fbd8bb0af',
					...rest,
				]),
			)
		: processor;
	return { compiler, processor, artifactProcessor };
}

// Include the ordered selections and targets, not catalog metadata or the
// display family (the explicit id, not that label, determines filenames).
export function compilationIdentity(
	compiler: string,
	{ family: _, ...plan }: ReturnType<typeof planFamily>,
) {
	return sha256(JSON.stringify({ compiler, plan }));
}

export function artifactIdentity(
	tooling: Awaited<ReturnType<typeof processorIdentities>>,
	{ families: [family], subsets }: Pick<BuildInputs, 'families' | 'subsets'>,
) {
	const { characters } = family.distribution;
	const processor =
		characters.type === 'subsets' && characters.includeExtra
			? tooling.processor
			: tooling.artifactProcessor;
	return sha256(JSON.stringify({ processor, family, subsets }));
}
