import { Command, CommanderError } from 'commander';

import manifest from '../package.json' with { type: 'json' };
import { type BuildOptions, build } from './commands/build.ts';
import type { RecipeOptions } from './commands/recipes.ts';
import { checkOptionValues } from './options.ts';

export async function cli(...args: string[]) {
	let result: unknown;
	let output = '';
	const write = (text: string) => {
		output += text;
	};
	const program = new Command('fontsource')
		.version(manifest.version, '-v, --version')
		.exitOverride()
		.hook('preAction', checkOptionValues)
		.showHelpAfterError()
		.configureOutput({ writeOut: write, writeErr: write });

	program
		.command('build [inputs...]')
		.description(
			'Build packages from registry IDs, a local source directory or a pinned tree',
		)
		.option('--all', 'select the entire catalog instead of family IDs')
		.option(
			'--from <directory>',
			'rebuild from a package tree and its inventories',
		)
		.option('--offline', 'with --from, use only local and cached fonts')
		.option('--out <directory>', 'new output directory', 'dist')
		.action(async (ids: string[], options: BuildOptions) => {
			result = await build(ids, options);
		});

	program
		.command('inspect <font-file>')
		.description('Inspect a local font')
		.option('--json', 'print full inspection data (default when piped)')
		.action(async (file: string, { json }: { json?: boolean }) => {
			const { inspect, formatInspection } = await import(
				'./commands/inspect.ts'
			);
			const font = await inspect(file);
			result = process.stdout.isTTY && !json ? formatInspection(font) : font;
		});

	program
		.command('verify [directory]')
		.description(
			'Check a source submission or complete package tree (default: current directory)',
		)
		.option(
			'--build [out]',
			'Check originals and built fonts with ots-sanitize; optionally keep the preview in a new directory',
		)
		.action(async (directory = '.', { build }: { build?: true | string }) => {
			const { verify } = await import('./commands/verify.ts');
			result = await verify(directory, build);
		});

	const group = program
		.command('recipes')
		.description('Check and stage upstream font releases for review');
	function run(action: 'lock' | 'check' | 'update') {
		return async (key: string | undefined, options: RecipeOptions) => {
			const { recipes } = await import('./commands/recipes.ts');
			result = await recipes(action, key, options);
		};
	}
	group
		.command('plan')
		.description(
			'List recipe work as JSON before checking out the source fonts',
		)
		.option('--full', 'Plan a full replay without querying upstream releases')
		.action(async (options: RecipeOptions) => {
			const { recipes } = await import('./commands/recipes.ts');
			result = await recipes('plan', undefined, options);
		});
	group
		.command('lock <recipe>')
		.description('Stage an initial lock or replay the accepted release')
		.action(run('lock'));
	group
		.command('check [recipe]')
		.description('Verify releases and report updates without keeping files')
		.action(run('check'));
	group
		.command('update [recipe]')
		.description('Stage verified changes in a new review directory')
		.option('--all', 'Check every recipe')
		.option(
			'--out <directory>',
			'New review directory (default: temporary directory)',
		)
		.option(
			'--discover',
			'Skip matching GitHub releases without checking local files',
		)
		.option(
			'--batch <file>',
			'Use a workflow plan from this checkout; skip accepted builds marked incremental',
		)
		.action(run('update'));

	try {
		await program.parseAsync(args.length ? args : ['--help'], { from: 'user' });
		return result;
	} catch (error) {
		if (!(error instanceof CommanderError)) {
			throw error;
		}
		if (error.exitCode === 0) {
			return output.trimEnd();
		}
		throw new Error(output.trimEnd(), { cause: error });
	}
}
