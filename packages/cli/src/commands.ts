import {
	downloadPackages,
	registryUrl,
} from '@fontsource-utils/packager/download';
import { loadArtifactCatalog } from '@fontsource-utils/registry/catalog';
import { IdSchema } from '@fontsource-utils/registry/views';
import { Command, CommanderError } from 'commander';
import { z } from 'zod';

import { version } from '../package.json';
import { checkOptionValues } from './options.ts';

interface BuildOptions {
	all?: boolean;
	out?: string;
	withoutFonts?: boolean;
}

async function build(requested: string[], options: BuildOptions) {
	if (!!requested.length === !!options.all) {
		throw new Error('Specify family IDs or --all');
	}
	const ids = options.all
		? (await loadArtifactCatalog(registryUrl)).eligible
		: z.array(IdSchema).parse([...new Set(requested)]);
	if (!ids.length) {
		throw new Error('Empty selection');
	}
	const textOnly = options.withoutFonts ?? false;
	const out = options.out ?? (textOnly ? 'review' : 'dist');
	await downloadPackages(ids, { out, textOnly });
	return { families: ids.length, directory: out };
}

export async function cli(...args: string[]) {
	let result: unknown;
	let output = '';
	const write = (text: string) => {
		output += text;
	};
	const program = new Command('fontsource')
		.version(version, '-v, --version')
		.exitOverride()
		.hook('preAction', checkOptionValues)
		.showHelpAfterError()
		.configureOutput({ writeOut: write, writeErr: write });

	program
		.command('build [ids...]')
		.description('Download verified CSS and WOFF2 into a new directory')
		.option('--all', 'select the eligible catalog instead of family IDs')
		.option('--out <directory>', 'output directory (default: dist or review)')
		.option('--without-fonts', 'generate review files from manifests only')
		.action(async (ids: string[], options: BuildOptions) => {
			result = await build(ids, options);
		});

	program
		.command('inspect <font-file>')
		.description('Inspect a local font')
		.action(async (file: string) => {
			const { inspect } = await import('./sources');
			result = await inspect(file);
		});

	program
		.command('verify <source-directory>')
		.description('Check a local sources/<id> submission')
		.action(async (directory: string) => {
			const { verify } = await import('./sources');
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
