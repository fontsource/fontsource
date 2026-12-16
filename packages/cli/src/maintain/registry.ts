import { appendFile } from 'node:fs/promises';

import type { Command } from 'commander';

export function registryCommands(registry: Command) {
	registry.description('Generate, validate and archive registry data');

	registry
		.command('validate [directory]')
		.description('Validate the registry (default: registry/data)')
		.action(async (directory?: string) => {
			const { validateRegistry } = await import(
				'@fontsource-utils/registry/validate'
			);
			await validateRegistry(directory);
			console.log('Registry is valid');
		});

	registry
		.command('check <repository>')
		.description('Check font-files submissions in a disposable copy')
		.action(async (repository: string) => {
			const { checkFontFiles } = await import(
				'@fontsource-utils/registry/font-files'
			);
			await checkFontFiles(repository);
		});

	registry
		.command('sync <repository>')
		.description('Write changed font-files submissions to registry/data')
		.option('--sparse', 'update the sparse checkout of a disposable clone')
		.action(async (repository: string, { sparse }: { sparse?: boolean }) => {
			const { checkFontFiles } = await import(
				'@fontsource-utils/registry/font-files'
			);
			await checkFontFiles(repository, { write: true, sparse });
		});

	registry
		.command(
			'generate <google> <google-sha> <icons> <icons-sha> <nam> <nam-sha> <files> <files-sha>',
		)
		.description('Regenerate the catalog from four pinned Git checkouts')
		.action(
			async (
				google: string,
				googleSha: string,
				icons: string,
				iconsSha: string,
				nam: string,
				namSha: string,
				files: string,
				filesSha: string,
			) => {
				const { generateRegistry } = await import(
					'@fontsource-utils/registry/generate'
				);
				await generateRegistry(
					google,
					googleSha,
					icons,
					iconsSha,
					nam,
					namSha,
					files,
					filesSha,
				);
			},
		);

	registry
		.command('refresh-emoji <repository> <directory>')
		.description('Refresh reviewed Google emoji coverage from upstream CSS')
		.action(async (repo: string, directory: string) => {
			const { refreshGoogleEmoji } = await import(
				'@fontsource-utils/registry/emoji'
			);
			await refreshGoogleEmoji(repo, directory);
		});

	registry
		.command('archive')
		.description('Stage a registry snapshot or promote completed shards')
		.requiredOption('--base <revision>', 'expected live revision')
		.option('--stage', 'upload the snapshot and plan artifact builds')
		.option('--promote <directory>', 'publish the completed snapshot')
		.option('--full', 'reconcile all objects')
		.action(
			async (options: {
				base: string;
				stage?: boolean;
				promote?: string;
				full?: boolean;
			}) => {
				const { archiveRegistry } = await import(
					'@fontsource-utils/registry/archive'
				);
				const matrix = await archiveRegistry(options);
				if (matrix?.include.length && process.env.GITHUB_OUTPUT) {
					await appendFile(
						process.env.GITHUB_OUTPUT,
						`matrix=${JSON.stringify(matrix)}\n`,
					);
				}
			},
		);
}
