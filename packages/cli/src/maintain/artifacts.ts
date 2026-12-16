import type { ArtifactBuildOptions } from '@fontsource-utils/registry/artifacts';
import type { Command } from 'commander';

export function artifactCommands(artifacts: Command) {
	artifacts.description('Plan, build and compare web fonts');

	artifacts
		.command('plan <revision> [ids...]')
		.description('Print the JSON shard matrix for a pinned registry')
		.action(async (revision: string, ids: string[]) => {
			const { planArtifacts } = await import('@fontsource-utils/registry/plan');
			console.log(JSON.stringify(await planArtifacts(revision, ids)));
		});

	artifacts
		.command('build [ids...]')
		.description('Build selected families or the entire eligible catalog')
		.requiredOption('--inputs <directory>', 'frozen inputs')
		.requiredOption('--out <directory>', 'prepared assets')
		.option('--registry-url <url>', 'registry origin')
		.option('--revision <sha>', 'pinned registry revision')
		.option('--upload', 'upload verified assets to R2')
		.option('--skip-current', 'reuse current artifacts')
		.option(
			'--stage <file>',
			'write shard pointers instead of advancing discovery',
		)
		.action(async (ids: string[], options: ArtifactBuildOptions) => {
			if (!options.inputs || !options.out) {
				throw new Error('Specify --inputs and --out directories');
			}
			const { buildArtifacts } = await import(
				'@fontsource-utils/registry/artifacts'
			);
			await buildArtifacts(ids, options);
		});

	artifacts
		.command('compare <directory>')
		.description('Compare a package against Google Fonts web output')
		.option('--entry <file>', 'CSS entrypoint', 'index.css')
		.option('--subset <name>', 'named subset', 'latin')
		.option('--baseline <directory>', 'previous package to compare imports')
		.action(
			async (
				directory: string,
				options: { entry: string; subset: string; baseline?: string },
			) => {
				const { compareGoogleWeb } = await import(
					'@fontsource-utils/registry/compare'
				);
				const { report, different } = await compareGoogleWeb(
					directory,
					options,
				);
				console.log(JSON.stringify(report, null, 2));
				if (different) {
					process.exitCode = 1;
				}
			},
		);
}
