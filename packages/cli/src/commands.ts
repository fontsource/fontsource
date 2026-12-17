import { Command, CommanderError } from 'commander';

import manifest from '../package.json' with { type: 'json' };
import { type BuildOptions, build } from './commands/build.ts';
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
		.option('--all', 'select the eligible catalog instead of family IDs')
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
		.action(async (directory = '.') => {
			const { verify } = await import('./commands/verify.ts');
			result = await verify(directory);
		});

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
